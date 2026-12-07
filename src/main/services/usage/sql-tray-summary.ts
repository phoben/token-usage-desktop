import type BetterSqlite3 from 'better-sqlite3'
import { traySummary, type TraySummary } from '../../tray-summary'
import type { ToolDescriptor } from '../ingestion/types'
import { statDay } from './aggregate'
import { loadUsageReport } from './load-report'

type SqliteDatabase = BetterSqlite3.Database

export function sqlTraySummary(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  timeZone: string,
  excludedDirectories: readonly string[],
): TraySummary {
  const today = statDay(new Date().toISOString(), timeZone)
  const report = loadUsageReport(
    database,
    tools,
    { projectId: null, groupId: null, toolId: null, model: null, startDay: today, endDay: today, today, timeZone },
    { includeUnassignedItems: false, excludedDirectories },
  )
  return traySummary({
    total: report.totals.total,
    duration: report.totals.duration,
    projects: report.projectReferences.map((project) => ({ name: project.name, today: project.today })),
  })
}