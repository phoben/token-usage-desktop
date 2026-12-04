import type BetterSqlite3 from 'better-sqlite3'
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
import { readStoredEvents } from './sqlite-store'
import { readStoredTurnDurations } from './turn-duration-store'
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

let cachedBundle: ReportSourceBundle | null = null

export function invalidateReportSourceCache(): void {
  cachedBundle = null
}

export function readReportSourceBundle(
  database: SqliteDatabase,
  place?: (event: StoredEvent) => ReportPlacement,
): ReportSourceBundle {
  if (place === undefined && cachedBundle !== null) {
    return cachedBundle
  }
  const bundle = buildReportSourceBundle(database, place)
  if (place === undefined) {
    cachedBundle = bundle
  }
  return bundle
}

function buildReportSourceBundle(
  database: SqliteDatabase,
  place?: (event: StoredEvent) => ReportPlacement,
): ReportSourceBundle {
  const placements = readPlacements(database)
  const workspaces = readEventWorkspaces(database)
  const sessions = readEventSessions(database)
  const events = readStoredEvents(database).map((event) => {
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
  return {
    events,
    turnDurations: readStoredTurnDurations(database),
    suppressedUnassignedIds: readSuppressedUnassigned(database),
    projectCatalog: readProjectCatalog(database),
  }
}