import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { ipcMain } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import type { AssignmentRequest, ExportResult, SuppressUnassignedRequest } from '../../shared/contracts/desktop-api'
import { reportChannels } from '../../shared/contracts/report-channels'
import type { ReportQuery, UnassignedItem, UnassignedListRequest, UsageReport } from '../../shared/contracts/usage-report'
import {
  assignSelected,
  readEventSessions,
  readEventWorkspaces,
  readPlacements,
  preferredDirectoryLabel,
  readProjectCatalog,
  readSuppressedUnassigned,
  readWorkspaceRepo,
  suppressUnassigned,
} from '../services/usage/assignment-store'
import { buildWorkbookSnapshot } from '../services/usage/export-snapshot'
import { eventIdentity, type StoredEvent } from '../services/usage/event'
import type { ToolDescriptor } from '../services/ingestion/types'
import { buildUsageReport, type ReportEvent } from '../services/usage/report'
import { readStoredEvents } from '../services/usage/sqlite-store'
import { workbookBytes } from '../services/usage/write-workbook'

type ReportPlacement = {
  projectId: string | null
  projectName: string | null
}

type ReportSource = {
  database(): BetterSqlite3.Database
  tools(): readonly ToolDescriptor[]
  onQuery?(): void
  /** 正式入口读取当前 Windows 时区。测试注入固定时区，不改系统设置。 */
  resolveTimeZone?: () => string
  /** 旧的测试摆放。正式入口和窗口验收不提供，归属以账本为准。 */
  place?(event: StoredEvent): ReportPlacement
  /** 正式入口弹出保存对话框。窗口验收改写成临时文件，避免挡住界面。 */
  chooseExportFile?(query: ReportQuery): Promise<string | null>
  excludedDirectories?(): readonly string[]
}

export function registerReportIpc(source: ReportSource): void {
  ipcMain.handle(reportChannels.query, (_event, payload: unknown): UsageReport => {
    source.onQuery?.()
    const query = parseReportQuery(payload, source.resolveTimeZone?.() ?? 'Asia/Shanghai')
    const database = source.database()
    const suppressed = readSuppressedUnassigned(database)
    const projectCatalog = readProjectCatalog(database)
    return buildUsageReport(reportEvents(source), query, source.tools(), {
      includeUnassignedItems: false,
      suppressedUnassignedIds: suppressed,
      excludedDirectories: source.excludedDirectories?.() ?? [],
      projectCatalog,
    })
  })
  ipcMain.handle(reportChannels.unassigned, (_event, payload: unknown): readonly UnassignedItem[] => {
    const listRequest = parseUnassignedList(payload, source.resolveTimeZone?.() ?? 'Asia/Shanghai')
    const database = source.database()
    const suppressed = readSuppressedUnassigned(database)
    const projectCatalog = readProjectCatalog(database)
    return buildUsageReport(reportEvents(source), listRequest.query, source.tools(), {
      suppressedUnassignedIds: suppressed,
      includeHiddenUnassigned: listRequest.includeHidden,
      excludedDirectories: source.excludedDirectories?.() ?? [],
      projectCatalog,
    }).unassigned
  })
  ipcMain.handle(reportChannels.export, async (_event, payload: unknown): Promise<ExportResult | null> => {
    const query = parseReportQuery(payload, source.resolveTimeZone?.() ?? 'Asia/Shanghai')
    const database = source.database()
    const suppressed = readSuppressedUnassigned(database)
    const projectCatalog = readProjectCatalog(database)
    const report = buildUsageReport(reportEvents(source), query, source.tools(), {
      suppressedUnassignedIds: suppressed,
      excludedDirectories: source.excludedDirectories?.() ?? [],
      projectCatalog,
    })
    const bytes = await workbookBytes(buildWorkbookSnapshot(report, query, new Date().toISOString()))
    const filePath = await source.chooseExportFile?.(query)
    if (filePath === null || filePath === undefined || filePath.length === 0) {
      return null
    }
    if (!filePath.toLowerCase().endsWith('.xlsx')) {
      throw new Error('导出文件必须是 xlsx')
    }
    writeFileSync(filePath, bytes)
    return { fileName: path.basename(filePath) }
  })
  ipcMain.handle(reportChannels.assign, (_event, payload: unknown): void => {
    const request = parseAssignment(payload)
    const database = source.database()
    const identities = request.eventIds.map(parseEventId)
    const repoIds = request.remember
      ? identities.flatMap((identity) => {
          const repoId = readWorkspaceRepo(database, identity)
          return repoId === null ? [] : [repoId]
        })
      : []
    assignSelected(database, { identities, projectId: request.projectId, repoIdsToRemember: repoIds })
  })
  ipcMain.handle(reportChannels.suppress, (_event, payload: unknown): void => {
    const request = parseSuppress(payload)
    suppressUnassigned(
      source.database(),
      request.eventIds.map(parseEventId),
    )
  })
}

function parseUnassignedList(value: unknown, timeZone: string): UnassignedListRequest {
  if (typeof value === 'object' && value !== null && 'query' in value) {
    const record = value as Record<string, unknown>
    return {
      query: parseReportQuery(record.query, timeZone),
      includeHidden: record.includeHidden === true,
    }
  }
  return { query: parseReportQuery(value, timeZone), includeHidden: false }
}

function reportEvents(source: ReportSource): ReportEvent[] {
  const database = source.database()
  const placements = readPlacements(database)
  const workspaces = readEventWorkspaces(database)
  const sessions = readEventSessions(database)
  return readStoredEvents(database).map((event) => {
    const identity = eventIdentity(event)
    const stored = placements.get(identity)
    const workspace = workspaces.get(identity) ?? null
    const session = sessions.get(identity) ?? null
    const placed = source.place?.(event) ?? {
      projectId: stored?.projectId ?? null,
      projectName: stored?.projectName ?? null,
    }
    const label = preferredDirectoryLabel(workspace?.label ?? null, stored?.directory?.label ?? null)
    const directoryKey = workspace?.directoryKey ?? stored?.directory?.directoryKey ?? null
    return {
      event,
      projectId: placed.projectId,
      projectName: placed.projectName,
      directory: directoryKey === null || label === null ? null : { directoryKey, label },
      directories: stored?.directories ?? [],
      session,
    }
  })
}

function parseReportQuery(value: unknown, timeZone: string): ReportQuery {
  if (typeof value !== 'object' || value === null) {
    throw new Error('报表查询无效')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  const expected = ['endDay', 'model', 'projectId', 'startDay', 'timeZone', 'today', 'toolId']
  if (keys.length !== expected.length || expected.some((key, index) => keys[index] !== key)) {
    throw new Error('报表查询无效')
  }
  if (typeof record.timeZone !== 'string') {
    throw new Error('统计时区无效')
  }
  return {
    projectId: parseOptionalId(record.projectId, '项目'),
    toolId: parseOptionalId(record.toolId, '工具'),
    model: parseOptionalId(record.model, '模型'),
    startDay: parseDay(record.startDay),
    endDay: parseDay(record.endDay),
    today: parseDay(record.today),
    timeZone,
  }
}

function parseOptionalId(value: unknown, label: string): string | null {
  if (value === null) {
    return null
  }
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label}无效`)
  }
  return value
}

function parseDay(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('统计日期无效')
  }
  return value
}

function parseSuppress(value: unknown): SuppressUnassignedRequest {
  if (typeof value !== 'object' || value === null) {
    throw new Error('屏蔽请求无效')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  if (keys.length !== 1 || keys[0] !== 'eventIds') {
    throw new Error('屏蔽请求无效')
  }
  if (!Array.isArray(record.eventIds) || record.eventIds.length === 0 || record.eventIds.length > 100) {
    throw new Error('屏蔽记录无效')
  }
  if (!record.eventIds.every((item) => typeof item === 'string' && item.length > 0)) {
    throw new Error('屏蔽记录无效')
  }
  return { eventIds: record.eventIds }
}

function parseAssignment(value: unknown): AssignmentRequest {
  if (typeof value !== 'object' || value === null) {
    throw new Error('归属请求无效')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  if (keys.length !== 3 || keys[0] !== 'eventIds' || keys[1] !== 'projectId' || keys[2] !== 'remember') {
    throw new Error('归属请求无效')
  }
  if (!Array.isArray(record.eventIds) || record.eventIds.length === 0 || record.eventIds.length > 100) {
    throw new Error('归属记录无效')
  }
  if (!record.eventIds.every((item) => typeof item === 'string' && item.length > 0)) {
    throw new Error('归属记录无效')
  }
  if (typeof record.projectId !== 'string' || !/^[A-Za-z0-9:_-]{1,80}$/.test(record.projectId)) {
    throw new Error('目标项目无效')
  }
  if (typeof record.remember !== 'boolean') {
    throw new Error('归属请求无效')
  }
  return {
    eventIds: record.eventIds,
    projectId: record.projectId,
    remember: record.remember,
  }
}

function parseEventId(value: string): { toolId: string; sourceId: string; eventKey: string } {
  const parts = value.split('\u0000')
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new Error('归属记录无效')
  }
  return { toolId: parts[0] ?? '', sourceId: parts[1] ?? '', eventKey: parts[2] ?? '' }
}
