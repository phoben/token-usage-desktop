import type BetterSqlite3 from 'better-sqlite3'
import type { DirectorySource, MemoryRule, RepositoryProfile, WorkspaceEvidence } from './attribution'
import { eventIdentity } from './event'

type SqliteDatabase = BetterSqlite3.Database

export type EventIdentity = {
  readonly toolId: string
  readonly sourceId: string
  readonly eventKey: string
}

export type StoredSession = {
  readonly sessionKey: string
  readonly startedAt: string
  readonly title: string
}

export type EventPlacement = {
  readonly projectId: string
  readonly projectName: string
  readonly directory: DirectorySource | null
  readonly directories: readonly DirectorySource[]
}

export function ensureProject(db: SqliteDatabase, projectId: string, name: string, profile?: RepositoryProfile | null): void {
  db.prepare(
    `INSERT INTO projects (project_id, name, remote_url, owner_name, author_name, author_email, branch_name)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(project_id) DO UPDATE SET
       name = CASE
         WHEN excluded.name GLOB '仓库 [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]' THEN projects.name
         ELSE excluded.name
       END,
       remote_url = COALESCE(excluded.remote_url, projects.remote_url),
       owner_name = COALESCE(excluded.owner_name, projects.owner_name),
       author_name = COALESCE(projects.author_name, excluded.author_name),
       author_email = COALESCE(projects.author_email, excluded.author_email),
       branch_name = COALESCE(excluded.branch_name, projects.branch_name)`,
  ).run(
    projectId,
    name,
    profile?.remoteUrl ?? null,
    profile?.owner ?? null,
    profile?.authorName ?? null,
    profile?.authorEmail ?? null,
    profile?.branch ?? null,
  )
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

export function hasEventWorkspace(db: SqliteDatabase, identity: EventIdentity): boolean {
  const row = db
    .prepare(
      `SELECT 1 AS ok FROM event_workspaces WHERE tool_id = ? AND source_id = ? AND event_key = ? LIMIT 1`,
    )
    .get(identity.toolId, identity.sourceId, identity.eventKey) as { ok: number } | undefined
  return row !== undefined
}

export function writeWorkspace(db: SqliteDatabase, identity: EventIdentity, evidence: WorkspaceEvidence): void {
  db.prepare(
    `INSERT INTO event_workspaces (tool_id, source_id, event_key, directory_key, label, repo_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key)
     DO UPDATE SET directory_key = excluded.directory_key, label = excluded.label, repo_id = excluded.repo_id`,
  ).run(identity.toolId, identity.sourceId, identity.eventKey, evidence.directoryKey, evidence.label, evidence.repoId)
}

export function writeEventSessions(db: SqliteDatabase, events: readonly EventIdentity[], session: StoredSession): void {
  const insert = db.prepare(
    `INSERT INTO event_sessions (tool_id, source_id, event_key, session_key, started_at, title)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key)
     DO UPDATE SET
       session_key = excluded.session_key,
       started_at = excluded.started_at,
       title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE event_sessions.title END`,
  )
  for (const event of events) {
    insert.run(event.toolId, event.sourceId, event.eventKey, session.sessionKey, session.startedAt, session.title)
  }
}

export function readEventSessions(db: SqliteDatabase): Map<string, StoredSession> {
  const rows = db.prepare('SELECT tool_id, source_id, event_key, session_key, started_at, title FROM event_sessions').all() as {
    tool_id: string
    source_id: string
    event_key: string
    session_key: string
    started_at: string
    title: string
  }[]
  const sessions = new Map<string, StoredSession>()
  for (const row of rows) {
    sessions.set(eventIdentity({ toolId: row.tool_id, sourceId: row.source_id, eventKey: row.event_key }), {
      sessionKey: row.session_key,
      startedAt: row.started_at,
      title: row.title,
    })
  }
  return sessions
}

export function addDirectory(db: SqliteDatabase, projectId: string, directory: DirectorySource): void {
  const existing = db
    .prepare('SELECT label FROM project_directories WHERE project_id = ? AND directory_key = ?')
    .get(projectId, directory.directoryKey) as { label: string } | undefined
  if (existing !== undefined) {
    if (isPlaceholderDirectoryLabel(existing.label) && !isPlaceholderDirectoryLabel(directory.label)) {
      db.prepare('UPDATE project_directories SET label = ? WHERE project_id = ? AND directory_key = ?').run(
        directory.label,
        projectId,
        directory.directoryKey,
      )
    }
    publishDirectoryLabel(db, directory.directoryKey, directory.label)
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
  publishDirectoryLabel(db, directory.directoryKey, directory.label)
}

export function isPlaceholderDirectoryLabel(label: string): boolean {
  return label.startsWith('目录 ')
}

export function preferredDirectoryLabel(stored: string | null, known: string | null): string | null {
  if (stored !== null && !isPlaceholderDirectoryLabel(stored)) {
    return stored
  }
  if (known !== null && !isPlaceholderDirectoryLabel(known)) {
    return known
  }
  return stored
}

export function copyKnownDirectoryLabels(db: SqliteDatabase): boolean {
  const rows = db.prepare(`SELECT directory_key, label FROM project_directories WHERE label NOT LIKE '目录 %'`).all() as {
    directory_key: string
    label: string
  }[]
  const update = db.prepare(`UPDATE event_workspaces SET label = ? WHERE directory_key = ? AND label LIKE '目录 %'`)
  let changed = false
  const write = db.transaction(() => {
    for (const row of rows) {
      const result = update.run(row.label, row.directory_key)
      if (result.changes > 0) {
        changed = true
      }
    }
  })
  write()
  return changed
}

export function readEventWorkspaces(db: SqliteDatabase): Map<string, DirectorySource> {
  const rows = db.prepare('SELECT tool_id, source_id, event_key, directory_key, label FROM event_workspaces').all() as {
    tool_id: string
    source_id: string
    event_key: string
    directory_key: string
    label: string
  }[]
  const workspaces = new Map<string, DirectorySource>()
  for (const row of rows) {
    workspaces.set(eventIdentity({ toolId: row.tool_id, sourceId: row.source_id, eventKey: row.event_key }), {
      directoryKey: row.directory_key,
      label: row.label,
    })
  }
  return workspaces
}

export function publishDirectoryLabel(db: SqliteDatabase, directoryKey: string, label: string): void {
  if (isPlaceholderDirectoryLabel(label) || label.length === 0) {
    return
  }
  db.prepare(`UPDATE event_workspaces SET label = ? WHERE directory_key = ? AND label LIKE '目录 %'`).run(label, directoryKey)
}

export function assignIfUnassigned(db: SqliteDatabase, identity: EventIdentity, projectId: string): void {
  db.prepare(
    `INSERT INTO event_assignments (tool_id, source_id, event_key, project_id) VALUES (?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key) DO NOTHING`,
  ).run(identity.toolId, identity.sourceId, identity.eventKey, projectId)
}

export function suppressUnassigned(db: SqliteDatabase, identities: readonly EventIdentity[]): void {
  const insert = db.prepare(
    `INSERT INTO unassigned_suppressed (tool_id, source_id, event_key, hidden_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(tool_id, source_id, event_key) DO NOTHING`,
  )
  const hiddenAt = new Date().toISOString()
  const write = db.transaction(() => {
    for (const identity of identities) {
      insert.run(identity.toolId, identity.sourceId, identity.eventKey, hiddenAt)
    }
  })
  write()
}

export function readSuppressedUnassigned(db: SqliteDatabase): ReadonlySet<string> {
  const rows = db
    .prepare('SELECT tool_id, source_id, event_key FROM unassigned_suppressed')
    .all() as { tool_id: string; source_id: string; event_key: string }[]
  return new Set(rows.map((row) => eventIdentity({ toolId: row.tool_id, sourceId: row.source_id, eventKey: row.event_key })))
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
      `SELECT a.tool_id, a.source_id, a.event_key, a.project_id, p.name, w.directory_key, w.label AS workspace_label, d.label AS directory_label
       FROM event_assignments a
       JOIN projects p ON p.project_id = a.project_id
       LEFT JOIN event_workspaces w
         ON w.tool_id = a.tool_id AND w.source_id = a.source_id AND w.event_key = a.event_key
       LEFT JOIN project_directories d
         ON d.project_id = a.project_id AND d.directory_key = w.directory_key
       ORDER BY a.tool_id, a.source_id, a.event_key`,
    )
    .all() as {
    tool_id: string
    source_id: string
    event_key: string
    project_id: string
    name: string
    directory_key: string | null
    workspace_label: string | null
    directory_label: string | null
  }[]
  const placements = new Map<string, EventPlacement>()
  for (const row of rows) {
    const label = preferredDirectoryLabel(row.workspace_label, row.directory_label)
    placements.set(eventIdentity({ toolId: row.tool_id, sourceId: row.source_id, eventKey: row.event_key }), {
      projectId: row.project_id,
      projectName: row.name,
      directory: row.directory_key === null || label === null ? null : { directoryKey: row.directory_key, label },
      directories: directories.get(row.project_id) ?? [],
    })
  }
  return placements
}

export type ProjectCatalogEntry = {
  readonly remoteUrl: string | null
  readonly ownerName: string | null
  readonly authorName: string | null
  readonly authorEmail: string | null
  readonly branchName: string | null
  readonly workspaceLabels: readonly string[]
}

export function readProjectCatalog(db: SqliteDatabase): Map<string, ProjectCatalogEntry> {
  const catalog = new Map<string, ProjectCatalogEntry>()
  const profileRows = db
    .prepare(
      `SELECT project_id, remote_url, owner_name, author_name, author_email, branch_name
       FROM projects`,
    )
    .all() as {
    project_id: string
    remote_url: string | null
    owner_name: string | null
    author_name: string | null
    author_email: string | null
    branch_name: string | null
  }[]
  for (const row of profileRows) {
    catalog.set(row.project_id, {
      remoteUrl: textOrNull(row.remote_url),
      ownerName: textOrNull(row.owner_name),
      authorName: textOrNull(row.author_name),
      authorEmail: textOrNull(row.author_email),
      branchName: textOrNull(row.branch_name),
      workspaceLabels: [],
    })
  }
  const directoryRows = db
    .prepare('SELECT project_id, label FROM project_directories ORDER BY position, directory_key')
    .all() as { project_id: string; label: string }[]
  for (const row of directoryRows) {
    const label = textOrNull(row.label)
    if (label === null) {
      continue
    }
    const current = catalog.get(row.project_id) ?? {
      remoteUrl: null,
      ownerName: null,
      authorName: null,
      authorEmail: null,
      branchName: null,
      workspaceLabels: [],
    }
    const workspaceLabels = current.workspaceLabels.includes(label) ? current.workspaceLabels : [...current.workspaceLabels, label]
    catalog.set(row.project_id, { ...current, workspaceLabels })
  }
  return catalog
}

function textOrNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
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
