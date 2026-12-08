import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { ipcMain } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import {
  MAX_ASSIGNMENT_EVENT_IDS,
  type AssignmentRequest,
  type ExportResult,
  type SuppressUnassignedRequest,
} from '../../shared/contracts/desktop-api'
import { reportChannels } from '../../shared/contracts/report-channels'
import type {
  ReportQuery,
  ReportSessionNode,
  SessionListRequest,
  UnassignedItem,
  UnassignedListRequest,
  UsageReport,
} from '../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../services/ingestion/types'
import type { StoredEvent } from '../services/usage/event'
import {
  buildExportFileName,
  buildWorkbookSnapshot,
  scopeSummaryLabel,
} from '../services/usage/export-snapshot'
import { loadToolSessions, loadUnassignedItems, loadUsageReport } from '../services/usage/load-report'
import { applyAssignmentRequest, applySuppressRequest } from '../services/usage/report-actions'
import { invalidateReportSourceCache } from '../services/usage/report-source-cache'
import { workbookBytes } from '../services/usage/write-workbook'

type ReportPlacement = {
  projectId: string | null
  projectName: string | null
}

type ReportSource = {
  database?(): BetterSqlite3.Database
  tools?(): readonly ToolDescriptor[]
  onQuery?(): void
  onQueryDone?(): void
  /** 正式入口把查询交给账本线程。窗口验收仍直接读本进程里的测试库。 */
  queryReport?(query: ReportQuery): Promise<UsageReport>
  sessionsReport?(request: SessionListRequest): Promise<readonly ReportSessionNode[]>
  unassignedReport?(request: UnassignedListRequest): Promise<readonly UnassignedItem[]>
  exportBytes?(query: ReportQuery): Promise<Uint8Array>
  assignEvents?(request: AssignmentRequest): Promise<void>
  suppressEvents?(request: SuppressUnassignedRequest): Promise<void>
  /** 正式入口读取当前 Windows 时区。测试注入固定时区，不改系统设置。 */
  resolveTimeZone?: () => string
  /** 旧的测试摆放。正式入口和窗口验收不提供，归属以账本为准。 */
  place?(event: StoredEvent): ReportPlacement
  /** 正式入口弹出保存对话框。窗口验收改写成临时文件，避免挡住界面。 */
  chooseExportFile?(suggestedFileName: string): Promise<string | null>
  chooseShareImage?(fileName: string): Promise<string | null>
  excludedDirectories?(): readonly string[]
}

export function createReportChannelHandlers(
  source: ReportSource,
): Readonly<Record<string, (payload: unknown) => unknown | Promise<unknown>>> {
  const timeZone = () => source.resolveTimeZone?.() ?? 'Asia/Shanghai'
  return {
    [reportChannels.query]: async (payload: unknown): Promise<UsageReport> => {
      source.onQuery?.()
      try {
        const query = parseReportQuery(payload, timeZone())
        if (source.queryReport !== undefined) {
          return await source.queryReport(query)
        }
        return loadUsageReport(requireDatabase(source), requireTools(source), query, {
          includeUnassignedItems: false,
          excludedDirectories: source.excludedDirectories?.() ?? [],
          ...(source.place === undefined ? {} : { place: source.place }),
        })
      } finally {
        source.onQueryDone?.()
      }
    },
    [reportChannels.sessions]: async (payload: unknown): Promise<readonly ReportSessionNode[]> => {
      const request = parseSessionList(payload, timeZone())
      if (source.sessionsReport !== undefined) {
        return await source.sessionsReport(request)
      }
      return loadToolSessions(
        requireDatabase(source),
        requireTools(source),
        request,
        source.excludedDirectories?.() ?? [],
      )
    },
    [reportChannels.unassigned]: (payload: unknown): readonly UnassignedItem[] | Promise<readonly UnassignedItem[]> => {
      const listRequest = parseUnassignedList(payload, timeZone())
      if (source.unassignedReport !== undefined) {
        return source.unassignedReport(listRequest)
      }
      return loadUnassignedItems(
        requireDatabase(source),
        requireTools(source),
        listRequest.query,
        listRequest.includeHidden,
        source.excludedDirectories?.() ?? [],
      )
    },
    [reportChannels.export]: async (payload: unknown): Promise<ExportResult | null> => {
      const query = parseReportQuery(payload, timeZone())
      const exportedAt = new Date().toISOString()
      const report =
        source.queryReport !== undefined
          ? await source.queryReport(query)
          : loadUsageReport(requireDatabase(source), requireTools(source), query, {
              excludedDirectories: source.excludedDirectories?.() ?? [],
            })
      const suggestedFileName = buildExportFileName(scopeSummaryLabel(query, report), query.startDay, query.endDay)
      const filePath = await source.chooseExportFile?.(suggestedFileName)
      if (filePath === null || filePath === undefined || filePath.length === 0) {
        return null
      }
      if (!filePath.toLowerCase().endsWith('.xlsx')) {
        throw new Error('导出文件必须是 xlsx')
      }
      const bytes =
        source.exportBytes !== undefined
          ? await source.exportBytes(query)
          : await workbookBytes(buildWorkbookSnapshot(report, query, exportedAt))
      writeFileSync(filePath, bytes)
      return { fileName: path.basename(filePath) }
    },
    [reportChannels.assign]: async (payload: unknown): Promise<void> => {
      const request = parseAssignment(payload)
      if (source.assignEvents !== undefined) {
        await source.assignEvents(request)
        return
      }
      applyAssignmentRequest(requireDatabase(source), request)
      invalidateReportSourceCache()
    },
    [reportChannels.saveImage]: async (payload: unknown): Promise<ExportResult | null> => {
      const request = parseShareImage(payload)
      const filePath = await source.chooseShareImage?.(request.fileName)
      if (filePath === null || filePath === undefined || filePath.length === 0) {
        return null
      }
      if (!filePath.toLowerCase().endsWith('.png')) {
        throw new Error('分享图片必须是 png')
      }
      writeFileSync(filePath, request.bytes)
      return { fileName: path.basename(filePath) }
    },
    [reportChannels.suppress]: async (payload: unknown): Promise<void> => {
      const request = parseSuppress(payload)
      if (source.suppressEvents !== undefined) {
        await source.suppressEvents(request)
        return
      }
      applySuppressRequest(requireDatabase(source), request)
      invalidateReportSourceCache()
    },
  }
}

export function registerReportIpc(source: ReportSource): void {
  const handlers = createReportChannelHandlers(source)
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, payload: unknown) => handler(payload))
  }
}

function requireDatabase(source: ReportSource): BetterSqlite3.Database {
  if (source.database === undefined) {
    throw new Error('本地账本尚未打开')
  }
  return source.database()
}

function requireTools(source: ReportSource): readonly ToolDescriptor[] {
  if (source.tools === undefined) {
    throw new Error('工具清单还没有准备好')
  }
  return source.tools()
}

function parseSessionList(value: unknown, timeZone: string): SessionListRequest {
  if (typeof value !== 'object' || value === null) {
    throw new Error('会话查询无效')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  if (keys.length !== 4 || keys[0] !== 'directoryKey' || keys[1] !== 'projectId' || keys[2] !== 'query' || keys[3] !== 'toolId') {
    throw new Error('会话查询无效')
  }
  if (typeof record.projectId !== 'string' || record.projectId.length === 0) {
    throw new Error('会话查询无效')
  }
  if (typeof record.directoryKey !== 'string') {
    throw new Error('会话查询无效')
  }
  if (typeof record.toolId !== 'string' || record.toolId.length === 0) {
    throw new Error('会话查询无效')
  }
  return {
    projectId: record.projectId,
    directoryKey: record.directoryKey,
    toolId: record.toolId,
    query: parseReportQuery(record.query, timeZone),
  }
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

function parseReportQuery(value: unknown, timeZone: string): ReportQuery {
  if (typeof value !== 'object' || value === null) {
    throw new Error('报表查询无效')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  const expected = ['endDay', 'groupId', 'model', 'projectId', 'startDay', 'timeZone', 'today', 'toolId']
  if (keys.length !== expected.length || expected.some((key, index) => keys[index] !== key)) {
    throw new Error('报表查询无效')
  }
  if (typeof record.timeZone !== 'string') {
    throw new Error('统计时区无效')
  }
  const projectId = parseOptionalId(record.projectId, '项目')
  const groupId = parseOptionalId(record.groupId, '分组')
  if (projectId !== null && groupId !== null) {
    throw new Error('项目与分组不可同时筛选')
  }
  const startDay = parseDay(record.startDay)
  const endDay = parseDay(record.endDay)
  if (startDay > endDay) {
    throw new Error('统计日期范围无效')
  }
  return {
    projectId,
    groupId,
    toolId: parseOptionalId(record.toolId, '工具'),
    model: parseOptionalId(record.model, '模型'),
    startDay,
    endDay,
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
  if (
    !Array.isArray(record.eventIds) ||
    record.eventIds.length === 0 ||
    record.eventIds.length > MAX_ASSIGNMENT_EVENT_IDS
  ) {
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
  if (
    !Array.isArray(record.eventIds) ||
    record.eventIds.length === 0 ||
    record.eventIds.length > MAX_ASSIGNMENT_EVENT_IDS
  ) {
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

function parseShareImage(value: unknown): { fileName: string; bytes: Uint8Array } {
  if (typeof value !== 'object' || value === null) {
    throw new Error('分享图片无效')
  }
  const record = value as Record<string, unknown>
  if (typeof record.fileName !== 'string' || !/^[^\\/:*?"<>|]{1,120}\.png$/i.test(record.fileName)) {
    throw new Error('分享图片名称无效')
  }
  const bytes = toPngBytes(record.bytes)
  if (bytes.byteLength < 8 || bytes.byteLength > 12_000_000) {
    throw new Error('分享图片无效')
  }
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
    throw new Error('分享图片无效')
  }
  return { fileName: record.fileName, bytes }
}

function toPngBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) {
    return value
  }
  throw new Error('分享图片无效')
}
