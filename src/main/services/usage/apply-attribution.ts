import type BetterSqlite3 from 'better-sqlite3'
import type { EventEvidence } from '../ingestion/types'
import { addDirectory, assignIfUnassigned, ensureProject, publishDirectoryLabel, readMemory, writeWorkspace } from './assignment-store'
import { projectForNewRecord } from './attribution'

export function rememberRepository(db: BetterSqlite3.Database, evidence: EventEvidence['evidence']): void {
  if (evidence.repoId === null || evidence.profile == null) {
    return
  }
  const projectId = projectForNewRecord(evidence, readMemory(db))
  if (projectId === null) {
    return
  }
  ensureProject(db, projectId, evidence.profile.name, evidence.profile)
  addDirectory(db, projectId, { directoryKey: evidence.directoryKey, label: evidence.label })
}

export function applyAttribution(db: BetterSqlite3.Database, items: readonly EventEvidence[]): void {
  for (const item of items) {
    writeWorkspace(db, item, item.evidence)
    publishDirectoryLabel(db, item.evidence.directoryKey, item.evidence.label)
    if (item.evidence.repoId === null) {
      continue
    }
    const projectId = projectForNewRecord(item.evidence, readMemory(db))
    if (projectId === null) {
      continue
    }
    const profile = item.evidence.profile ?? null
    const name = profile?.name ?? `仓库 ${projectId.slice(-6)}`
    ensureProject(db, projectId, name, profile)
    addDirectory(db, projectId, { directoryKey: item.evidence.directoryKey, label: item.evidence.label })
    assignIfUnassigned(db, item, projectId)
  }
}
