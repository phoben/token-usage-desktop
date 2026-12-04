import type BetterSqlite3 from 'better-sqlite3'
import type { ReportQuery, UnassignedItem, UsageReport } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { buildSidebarLayout, readGroupMemberIds } from './group-store'
import { buildWorkbookSnapshot } from './export-snapshot'
import type { StoredEvent } from './event'
import { buildUsageReport } from './report'
import { readReportSourceBundle } from './report-source-cache'
import { workbookBytes } from './write-workbook'

type SqliteDatabase = BetterSqlite3.Database

type ReportPlacement = {
  projectId: string | null
  projectName: string | null
}

export type LoadReportOptions = {
  readonly includeUnassignedItems?: boolean
  readonly includeHiddenUnassigned?: boolean
  readonly excludedDirectories?: readonly string[]
  readonly place?: (event: StoredEvent) => ReportPlacement
}

export function loadUsageReport(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  query: ReportQuery,
  options?: LoadReportOptions,
): UsageReport {
  const source = readReportSourceBundle(database, options?.place)
  const groupMemberIds = query.groupId === null ? undefined : readGroupMemberIds(database, query.groupId)
  const report = buildUsageReport(source.events, query, tools, {
    ...(options?.includeUnassignedItems === undefined ? {} : { includeUnassignedItems: options.includeUnassignedItems }),
    ...(options?.includeHiddenUnassigned === undefined ? {} : { includeHiddenUnassigned: options.includeHiddenUnassigned }),
    suppressedUnassignedIds: source.suppressedUnassignedIds,
    excludedDirectories: options?.excludedDirectories ?? [],
    projectCatalog: source.projectCatalog,
    turnDurations: source.turnDurations,
    ...(groupMemberIds === undefined ? {} : { groupMemberIds }),
  })
  const layout = buildSidebarLayout(database, report.projectReferences)
  return { ...report, ...layout }
}

export function loadUnassignedItems(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  query: ReportQuery,
  includeHidden: boolean,
  excludedDirectories: readonly string[],
): readonly UnassignedItem[] {
  return loadUsageReport(database, tools, query, {
    includeHiddenUnassigned: includeHidden,
    excludedDirectories,
  }).unassigned
}

export async function loadWorkbookBytes(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  query: ReportQuery,
  excludedDirectories: readonly string[],
  exportedAt: string,
): Promise<Buffer> {
  const report = loadUsageReport(database, tools, query, { excludedDirectories })
  return workbookBytes(buildWorkbookSnapshot(report, query, exportedAt))
}


