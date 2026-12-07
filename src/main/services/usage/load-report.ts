import type BetterSqlite3 from 'better-sqlite3'
import type { ReportQuery, ReportSessionNode, SessionListRequest, UnassignedItem, UsageReport } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { buildSidebarLayout, readGroupMemberIds } from './group-store'
import { buildWorkbookSnapshot } from './export-snapshot'
import type { StoredEvent } from './event'
import { statDay } from './aggregate'
import { buildSessionNodes, buildToolSessionContext, buildUsageReport } from './report'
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
  readonly includeSessions?: boolean
  readonly excludedDirectories?: readonly string[]
  readonly place?: (event: StoredEvent) => ReportPlacement
}

export function loadUsageReport(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  query: ReportQuery,
  options?: LoadReportOptions,
): UsageReport {
  const source = readReportSourceBundle(database, options?.place, query)
  const groupMemberIds = query.groupId === null ? undefined : readGroupMemberIds(database, query.groupId)
  const report = buildUsageReport(source.events, query, tools, {
    ...(options?.includeUnassignedItems === undefined ? {} : { includeUnassignedItems: options.includeUnassignedItems }),
    ...(options?.includeHiddenUnassigned === undefined ? {} : { includeHiddenUnassigned: options.includeHiddenUnassigned }),
    ...(options?.includeSessions === undefined ? {} : { includeSessions: options.includeSessions }),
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

export function loadToolSessions(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  request: SessionListRequest,
  excludedDirectories: readonly string[],
): readonly ReportSessionNode[] {
  const { query, projectId, directoryKey, toolId } = request
  const source = readReportSourceBundle(database, query)
  const groupMemberIds = query.groupId === null ? undefined : readGroupMemberIds(database, query.groupId)
  const duration = buildToolSessionContext(source.events, query, tools, {
    excludedDirectories,
    turnDurations: source.turnDurations,
    ...(groupMemberIds === undefined ? {} : { groupMemberIds }),
  })
  const resolvedDirectoryKey = directoryKey.length === 0 ? 'unknown' : directoryKey
  const scoped = source.events.filter((item) => {
    if (item.projectId !== projectId) {
      return false
    }
    const key = item.directory?.directoryKey ?? 'unknown'
    if (key !== resolvedDirectoryKey) {
      return false
    }
    if (item.event.toolId !== toolId) {
      return false
    }
    const day = statDay(item.event.occurredAt, query.timeZone)
    return day >= query.startDay && day <= query.endDay
  })
  return buildSessionNodes(scoped, query.timeZone, duration, toolId)
}

export async function loadWorkbookBytes(
  database: SqliteDatabase,
  tools: readonly ToolDescriptor[],
  query: ReportQuery,
  excludedDirectories: readonly string[],
  exportedAt: string,
): Promise<Buffer> {
  const report = loadUsageReport(database, tools, query, { includeSessions: true, excludedDirectories })
  return workbookBytes(buildWorkbookSnapshot(report, query, exportedAt))
}


