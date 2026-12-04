import type BetterSqlite3 from 'better-sqlite3'
import type { ReportQuery, UnassignedItem, UsageReport } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import {
  preferredDirectoryLabel,
  readEventSessions,
  readEventWorkspaces,
  readPlacements,
  readProjectCatalog,
  readSuppressedUnassigned,
} from './assignment-store'
import { buildSidebarLayout, readGroupMemberIds } from './group-store'
import { buildWorkbookSnapshot } from './export-snapshot'
import { eventIdentity, type StoredEvent } from './event'
import { buildUsageReport, type ReportEvent } from './report'
import { readStoredEvents } from './sqlite-store'
import { readStoredTurnDurations } from './turn-duration-store'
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
  const groupMemberIds = query.groupId === null ? undefined : readGroupMemberIds(database, query.groupId)
  const report = buildUsageReport(readReportEvents(database, options?.place), query, tools, {
    ...(options?.includeUnassignedItems === undefined ? {} : { includeUnassignedItems: options.includeUnassignedItems }),
    ...(options?.includeHiddenUnassigned === undefined ? {} : { includeHiddenUnassigned: options.includeHiddenUnassigned }),
    suppressedUnassignedIds: readSuppressedUnassigned(database),
    excludedDirectories: options?.excludedDirectories ?? [],
    projectCatalog: readProjectCatalog(database),
    turnDurations: readStoredTurnDurations(database),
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

function readReportEvents(database: SqliteDatabase, place?: (event: StoredEvent) => ReportPlacement): ReportEvent[] {
  const placements = readPlacements(database)
  const workspaces = readEventWorkspaces(database)
  const sessions = readEventSessions(database)
  return readStoredEvents(database).map((event) => {
    const identity = eventIdentity(event)
    const stored = placements.get(identity)
    const workspace = workspaces.get(identity) ?? null
    const session = sessions.get(identity) ?? null
    const placed = place?.(event) ?? {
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

