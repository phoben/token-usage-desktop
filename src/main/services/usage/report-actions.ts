import type BetterSqlite3 from 'better-sqlite3'
import type { AssignmentRequest, SuppressUnassignedRequest } from '../../../shared/contracts/desktop-api'
import { assignSelected, readWorkspaceRepo, suppressUnassigned } from './assignment-store'
import { eventIdParts } from './event-id'

type SqliteDatabase = BetterSqlite3.Database

export function applyAssignmentRequest(database: SqliteDatabase, request: AssignmentRequest): void {
  const identities = request.eventIds.map(eventIdParts)
  const repoIds = request.remember
    ? identities.flatMap((identity) => {
        const repoId = readWorkspaceRepo(database, identity)
        return repoId === null ? [] : [repoId]
      })
    : []
  assignSelected(database, { identities, projectId: request.projectId, repoIdsToRemember: repoIds })
}

export function applySuppressRequest(database: SqliteDatabase, request: SuppressUnassignedRequest): void {
  suppressUnassigned(
    database,
    request.eventIds.map(eventIdParts),
  )
}
