import { ipcMain } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import type { AssignmentRequest } from '../../shared/contracts/desktop-api'
import { reportChannels } from '../../shared/contracts/report-channels'
import type { ReportQuery, UsageReport } from '../../shared/contracts/usage-report'
import { assignSelected, readPlacements, readWorkspaceRepo } from '../services/usage/assignment-store'
import { eventIdentity, type StoredEvent } from '../services/usage/event'
import type { ToolDescriptor } from '../services/ingestion/types'
import { buildUsageReport } from '../services/usage/report'
import { readStoredEvents } from '../services/usage/sqlite-store'

type ReportPlacement = {
  projectId: string | null
  projectName: string | null
}

type ReportSource = {
  database(): BetterSqlite3.Database
  tools(): readonly ToolDescriptor[]
  onQuery?(): void
  /** 旧的测试摆放。正式入口和窗口验收不提供，归属以账本为准。 */
  place?(event: StoredEvent): ReportPlacement
}

export function registerReportIpc(source: ReportSource): void {
  ipcMain.handle(reportChannels.query, (_event, payload: unknown): UsageReport => {
    source.onQuery?.()
    const query = parseReportQuery(payload)
    const placements = readPlacements(source.database())
    const events = readStoredEvents(source.database()).map((event) => {
      const stored = placements.get(eventIdentity(event))
      const placed = source.place?.(event) ?? {
        projectId: stored?.projectId ?? null,
        projectName: stored?.projectName ?? null,
      }
      return {
        event,
        projectId: placed.projectId,
        projectName: placed.projectName,
        directories: stored?.directories ?? [],
      }
    })
    return buildUsageReport(events, query, source.tools())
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
}

function parseReportQuery(value: unknown): ReportQuery {
  if (typeof value !== 'object' || value === null) {
    throw new Error('报表查询无效')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  const expected = ['endDay', 'model', 'projectId', 'startDay', 'timeZone', 'today', 'toolId']
  if (keys.length !== expected.length || expected.some((key, index) => keys[index] !== key)) {
    throw new Error('报表查询无效')
  }
  if (record.timeZone !== 'Asia/Shanghai') {
    throw new Error('统计时区无效')
  }
  return {
    projectId: parseOptionalId(record.projectId, '项目'),
    toolId: parseOptionalId(record.toolId, '工具'),
    model: parseOptionalId(record.model, '模型'),
    startDay: parseDay(record.startDay),
    endDay: parseDay(record.endDay),
    today: parseDay(record.today),
    timeZone: 'Asia/Shanghai',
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
