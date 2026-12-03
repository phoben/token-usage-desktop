import type BetterSqlite3 from 'better-sqlite3'
import type { DirectorySource, MemoryRule, WorkspaceEvidence } from './attribution'
import { eventIdentity } from './event'

type SqliteDatabase = BetterSqlite3.Database

export type EventIdentity = {
  readonly toolId: string
  readonly sourceId: string
  readonly eventKey: string
}

export type EventPlacement = {
  readonly projectId: string
  readonly projectName: string
  readonly directories: readonly DirectorySource[]
}

export function ensureProject(db: SqliteDatabase, projectId: string, name: string): void {
  db.prepare(
    `INSERT INTO projects (project_id, name) VALUES (?, ?)
     ON CONFLICT(project_id) DO UPDATE SET name = excluded.name`,
  ).run(projectId, name)
}

export function replaceDirectories(db: SqliteDatabase, projectId: string, directories: readonly DirectorySource[]): void {
  const remove = db.prepare('DELETE FROM project_directories WHERE project_id = ?')
  const insert = db.prepare(
    'INSERT INTO project_directories (project_id, directory_key, label, position) VALUES (?, ?, ?, ?)',
  )
  const write = db.transaction(() => {
    remove.run(projectId)
    directories.forEach((directory, position) => {
      insert.run(projectId, directory.directoryKey, directory.label, position)
    })
  })
  write()
}

export function writeWorkspace(db: SqliteDatabase, identity: EventIdentity, evidence: WorkspaceEvidence): void {
  db.prepare(
    `INSERT INTO event_workspaces (tool_id, source_id, event_key, directory_key, label, repo_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key)
     DO UPDATE SET directory_key = excluded.directory_key, label = excluded.label, repo_id = excluded.repo_id`,
  ).run(identity.toolId, identity.sourceId, identity.eventKey, evidence.directoryKey, evidence.label, evidence.repoId)
}

export function addDirectory(db: SqliteDatabase, projectId: string, directory: DirectorySource): void {
  const existing = db
    .prepare('SELECT 1 AS present FROM project_directories WHERE project_id = ? AND directory_key = ?')
    .get(projectId, directory.directoryKey)
  if (existing !== undefined) {
    return
  }
  const row = db.prepare('SELECT COALESCE(MAX(position), -1) AS position FROM project_directories WHERE project_id = ?').get(projectId) as {
    position: number
  }
  db.prepare('INSERT INTO project_directories (project_id, directory_key, label, position) VALUES (?, ?, ?, ?)').run(
    projectId,
    directory.directoryKey,
    directory.label,
    row.position + 1,
  )
}

export function assignIfUnassigned(db: SqliteDatabase, identity: EventIdentity, projectId: string): void {
  db.prepare(
    `INSERT INTO event_assignments (tool_id, source_id, event_key, project_id) VALUES (?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key) DO NOTHING`,
  ).run(identity.toolId, identity.sourceId, identity.eventKey, projectId)
}

export function assignSelected(
  db: SqliteDatabase,
  input: {
    readonly identities: readonly EventIdentity[]
    readonly projectId: string
    readonly repoIdsToRemember: readonly string[]
  },
): void {
  const project = db.prepare('SELECT project_id FROM projects WHERE project_id = ?').get(input.projectId)
  if (project === undefined) {
    throw new Error('目标项目无效')
  }
  const insert = db.prepare(
    `INSERT INTO event_assignments (tool_id, source_id, event_key, project_id) VALUES (?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key) DO UPDATE SET project_id = excluded.project_id`,
  )
  const remember = db.prepare(
    `INSERT INTO workspace_memory (repo_id, project_id) VALUES (?, ?)
     ON CONFLICT(repo_id) DO UPDATE SET project_id = excluded.project_id`,
  )
  const write = db.transaction(() => {
    for (const identity of input.identities) {
      insert.run(identity.toolId, identity.sourceId, identity.eventKey, input.projectId)
    }
    for (const repoId of input.repoIdsToRemember) {
      if (repoId.length > 0) {
        remember.run(repoId, input.projectId)
      }
    }
  })
  write()
}

export function readPlacements(db: SqliteDatabase): Map<string, EventPlacement> {
  const directories = new Map<string, DirectorySource[]>()
  const directoryRows = db
    .prepare('SELECT project_id, directory_key, label FROM project_directories ORDER BY position, directory_key')
    .all() as { project_id: string; directory_key: string; label: string }[]
  for (const row of directoryRows) {
    const list = directories.get(row.project_id) ?? []
    list.push({ directoryKey: row.directory_key, label: row.label })
    directories.set(row.project_id, list)
  }
  const rows = db
    .prepare(
      `SELECT a.tool_id, a.source_id, a.event_key, a.project_id, p.name
       FROM event_assignments a
       JOIN projects p ON p.project_id = a.project_id
       ORDER BY a.tool_id, a.source_id, a.event_key`,
    )
    .all() as { tool_id: string; source_id: string; event_key: string; project_id: string; name: string }[]
  const placements = new Map<string, EventPlacement>()
  for (const row of rows) {
    placements.set(eventIdentity({ toolId: row.tool_id, sourceId: row.source_id, eventKey: row.event_key }), {
      projectId: row.project_id,
      projectName: row.name,
      directories: directories.get(row.project_id) ?? [],
    })
  }
  return placements
}

export function readMemory(db: SqliteDatabase): MemoryRule[] {
  const rows = db.prepare('SELECT repo_id, project_id FROM workspace_memory ORDER BY repo_id').all() as {
    repo_id: string
    project_id: string
  }[]
  return rows.map((row) => ({ repoId: row.repo_id, projectId: row.project_id }))
}

export function readWorkspaceRepo(db: SqliteDatabase, identity: EventIdentity): string | null {
  const row = db
    .prepare('SELECT repo_id FROM event_workspaces WHERE tool_id = ? AND source_id = ? AND event_key = ?')
    .get(identity.toolId, identity.sourceId, identity.eventKey) as { repo_id: string | null } | undefined
  if (row === undefined || row.repo_id === null || row.repo_id.length === 0) {
    return null
  }
  return row.repo_id
}
