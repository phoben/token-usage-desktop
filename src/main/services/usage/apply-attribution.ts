import type BetterSqlite3 from 'better-sqlite3'
import type { EventEvidence } from '../ingestion/types'
import { addDirectory, assignIfUnassigned, ensureProject, readMemory, writeWorkspace } from './assignment-store'
import { projectForNewRecord } from './attribution'

export function applyAttribution(db: BetterSqlite3.Database, items: readonly EventEvidence[]): void {
  for (const item of items) {
    writeWorkspace(db, item, item.evidence)
    if (item.evidence.repoId === null) {
      continue
    }
    const projectId = projectForNewRecord(item.evidence, readMemory(db))
    if (projectId === null) {
      continue
    }
    ensureProject(db, projectId, `仓库 ${projectId.slice(-6)}`)
    addDirectory(db, projectId, { directoryKey: item.evidence.directoryKey, label: item.evidence.label })
    assignIfUnassigned(db, item, projectId)
  }
}
