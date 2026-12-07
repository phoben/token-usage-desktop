import type BetterSqlite3 from 'better-sqlite3'
import type { ReportQuery } from '../../../shared/contracts/usage-report'
import type { ProjectCatalogEntry } from './assignment-store'
import {
  preferredDirectoryLabel,
  readEventSessions,
  readEventWorkspaces,
  readPlacements,
  readProjectCatalog,
  readSuppressedUnassigned,
} from './assignment-store'
import { eventIdentity, type StoredEvent } from './event'
import type { ReportEvent } from './report'
import { reportDaysForQuery } from './report-days'
import { readStoredEvents, readStoredEventsForDays } from './sqlite-store'
import { readStoredTurnDurations, readStoredTurnDurationsForDays } from './turn-duration-store'
import type { StoredTurnDuration } from './turn-duration'

type SqliteDatabase = BetterSqlite3.Database

type ReportPlacement = {
  projectId: string | null
  projectName: string | null
}

export type ReportSourceBundle = {
  readonly events: readonly ReportEvent[]
  readonly turnDurations: readonly StoredTurnDuration[]
  readonly suppressedUnassignedIds: ReadonlySet<string>
  readonly projectCatalog: ReadonlyMap<string, ProjectCatalogEntry>
}

export function invalidateReportSourceCache(): void {
  // 模块级对象缓存已移除；保留调用方接口以便写入路径继续失效报表读取。
}

export function readReportSourceBundle(
  database: SqliteDatabase,
  placeOrQuery?: ((event: StoredEvent) => ReportPlacement) | ReportQuery,
  maybeQuery?: ReportQuery,
): ReportSourceBundle {
  const place = typeof placeOrQuery === 'function' ? placeOrQuery : undefined
  const query = typeof placeOrQuery === 'object' && placeOrQuery !== null && 'startDay' in placeOrQuery ? placeOrQuery : maybeQuery
  return buildReportSourceBundle(database, place, query)
}

function buildReportSourceBundle(
  database: SqliteDatabase,
  place?: (event: StoredEvent) => ReportPlacement,
  query?: ReportQuery,
): ReportSourceBundle {
  const placements = readPlacements(database)
  const workspaces = readEventWorkspaces(database)
  const sessions = readEventSessions(database)
  const stored =
    query === undefined ? readStoredEvents(database) : readStoredEventsForDays(database, reportDaysForQuery(query))
  const turnDurations =
    query === undefined ? readStoredTurnDurations(database) : readStoredTurnDurationsForDays(database, reportDaysForQuery(query))
  const events = stored.map((event) => {
    const identity = eventIdentity(event)
    const storedPlacement = placements.get(identity)
    const workspace = workspaces.get(identity) ?? null
    const session = sessions.get(identity) ?? null
    const placed = place?.(event) ?? {
      projectId: storedPlacement?.projectId ?? null,
      projectName: storedPlacement?.projectName ?? null,
    }
    const label = preferredDirectoryLabel(workspace?.label ?? null, storedPlacement?.directory?.label ?? null)
    const directoryKey = workspace?.directoryKey ?? storedPlacement?.directory?.directoryKey ?? null
    return {
      event,
      projectId: placed.projectId,
      projectName: placed.projectName,
      directory: directoryKey === null || label === null ? null : { directoryKey, label },
      directories: storedPlacement?.directories ?? [],
      session,
    }
  })
  return {
    events,
    turnDurations,
    suppressedUnassignedIds: readSuppressedUnassigned(database),
    projectCatalog: readProjectCatalog(database),
  }
}