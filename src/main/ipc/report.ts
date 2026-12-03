import { ipcMain } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import { reportChannels } from '../../shared/contracts/report-channels'
import type { ReportQuery, UsageReport } from '../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../services/ingestion/types'
import type { StoredEvent } from '../services/usage/event'
import { buildUsageReport } from '../services/usage/report'
import { readStoredEvents } from '../services/usage/sqlite-store'

type ReportPlacement = {
  projectId: string | null
  projectName: string | null
}

type ReportSource = {
  database(): BetterSqlite3.Database
  tools(): readonly ToolDescriptor[]
  /** 测试窗口用来摆上项目行。正式入口不提供，读出的事件保持待归属。 */
  place?(event: StoredEvent): ReportPlacement
}

export function registerReportIpc(source: ReportSource): void {
  ipcMain.handle(reportChannels.query, (_event, payload: unknown): UsageReport => {
    const query = parseReportQuery(payload)
    const events = readStoredEvents(source.database()).map((event) => {
      const placed = source.place?.(event) ?? { projectId: null, projectName: null }
      return {
        event,
        projectId: placed.projectId,
        projectName: placed.projectName,
      }
    })
    return buildUsageReport(events, query, source.tools())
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
