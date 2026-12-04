import type BetterSqlite3 from 'better-sqlite3'
import type { ReportMetric, ReportProjectReference } from '../../../shared/contracts/usage-report'
import { DEFAULT_GROUP_ID, type ProjectGroupLayoutPatch, type ReportGroupReference, type SidebarGroupEntry, type SidebarProjectEntry } from '../../../shared/contracts/project-groups'

type SqliteDatabase = BetterSqlite3.Database

const idPattern = /^[A-Za-z0-9:_-]{1,80}$/

export function ensureDefaultGroup(db: SqliteDatabase): void {
  db.prepare(
    `INSERT INTO project_groups (group_id, name, position, built_in) VALUES (?, ?, 0, 1)
     ON CONFLICT(group_id) DO NOTHING`,
  ).run(DEFAULT_GROUP_ID, '默认分组')
}

export function readGroupMemberIds(db: SqliteDatabase, groupId: string): ReadonlySet<string> {
  const rows = db.prepare('SELECT project_id FROM projects WHERE group_id = ?').all(groupId) as { project_id: string }[]
  return new Set(rows.map((row) => row.project_id))
}

export function createProjectGroup(db: SqliteDatabase, name: string): string {
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > 40) {
    throw new Error('分组名称无效')
  }
  ensureDefaultGroup(db)
  const groupId = nextGroupId()
  const positionRow = db.prepare('SELECT COALESCE(MAX(position), -1) AS position FROM project_groups').get() as { position: number }
  db.prepare('INSERT INTO project_groups (group_id, name, position, built_in) VALUES (?, ?, ?, 0)').run(
    groupId,
    trimmed,
    positionRow.position + 1,
  )
  return groupId
}

export function deleteProjectGroup(db: SqliteDatabase, groupId: string): void {
  if (groupId === DEFAULT_GROUP_ID) {
    throw new Error('默认分组不能删除')
  }
  const row = db.prepare('SELECT built_in FROM project_groups WHERE group_id = ?').get(groupId) as { built_in: number } | undefined
  if (row === undefined) {
    throw new Error('分组无效')
  }
  if (row.built_in === 1) {
    throw new Error('默认分组不能删除')
  }
  const write = db.transaction(() => {
    const tail = db.prepare('SELECT COALESCE(MAX(sidebar_position), -1) AS position FROM projects WHERE group_id = ?').get(DEFAULT_GROUP_ID) as {
      position: number
    }
    let next = tail.position + 1
    const members = db.prepare('SELECT project_id FROM projects WHERE group_id = ? ORDER BY sidebar_position, project_id').all(groupId) as {
      project_id: string
    }[]
  for (const member of members) {
      db.prepare('UPDATE projects SET group_id = ?, sidebar_position = ? WHERE project_id = ?').run(DEFAULT_GROUP_ID, next, member.project_id)
      next += 1
    }
    db.prepare('DELETE FROM project_groups WHERE group_id = ?').run(groupId)
  })
  write()
}

export function applyProjectGroupLayout(db: SqliteDatabase, patch: ProjectGroupLayoutPatch): void {
  ensureDefaultGroup(db)
  if (patch.groups.length === 0) {
    throw new Error('分组布局无效')
  }
  const knownGroups = new Set(
    (db.prepare('SELECT group_id FROM project_groups ORDER BY position, group_id').all() as { group_id: string }[]).map((row) => row.group_id),
  )
  const knownProjects = new Set((db.prepare('SELECT project_id FROM projects').all() as { project_id: string }[]).map((row) => row.project_id))
  const seenProjects = new Set<string>()
  let hasDefault = false
  for (const group of patch.groups) {
    assertGroupId(group.groupId)
    if (!knownGroups.has(group.groupId)) {
      throw new Error('分组无效')
    }
    if (group.groupId === DEFAULT_GROUP_ID) {
      hasDefault = true
    }
    for (const projectId of group.projectIds) {
      assertProjectId(projectId)
      if (!knownProjects.has(projectId)) {
        throw new Error('目标项目无效')
      }
      if (seenProjects.has(projectId)) {
        throw new Error('分组布局无效')
      }
      seenProjects.add(projectId)
    }
  }
  if (!hasDefault) {
    throw new Error('默认分组不能移除')
  }
  for (const projectId of knownProjects) {
    if (!seenProjects.has(projectId)) {
      throw new Error('分组布局无效')
    }
  }
  const write = db.transaction(() => {
    patch.groups.forEach((group, groupPosition) => {
      db.prepare('UPDATE project_groups SET position = ? WHERE group_id = ?').run(groupPosition, group.groupId)
      group.projectIds.forEach((projectId, projectPosition) => {
        db.prepare('UPDATE projects SET group_id = ?, sidebar_position = ? WHERE project_id = ?').run(group.groupId, projectPosition, projectId)
      })
    })
  })
  write()
}

export function buildSidebarLayout(
  db: SqliteDatabase,
  references: readonly ReportProjectReference[],
): { readonly sidebarLayout: readonly SidebarGroupEntry[]; readonly groupReferences: readonly ReportGroupReference[] } {
  ensureDefaultGroup(db)
  const refById = new Map(references.map((item) => [item.projectId, item]))
  const groupRows = db
    .prepare('SELECT group_id, name, built_in FROM project_groups ORDER BY position, group_id')
    .all() as { group_id: string; name: string; built_in: number }[]
  const projectRows = db
    .prepare('SELECT project_id, group_id FROM projects ORDER BY sidebar_position, project_id')
    .all() as { project_id: string; group_id: string }[]
  const grouped = new Map<string, SidebarProjectEntry[]>()
  for (const row of projectRows) {
    const ref = refById.get(row.project_id)
    if (ref === undefined) {
      continue
    }
    const list = grouped.get(row.group_id) ?? []
    list.push({ projectId: ref.projectId, name: ref.name, today: ref.today })
    grouped.set(row.group_id, list)
  }
  const sidebarLayout: SidebarGroupEntry[] = []
  const groupReferences: ReportGroupReference[] = []
  for (const group of groupRows) {
    const projects = grouped.get(group.group_id) ?? []
    const today = sumToday(projects.map((item) => item.today))
    const entry: SidebarGroupEntry = {
      groupId: group.group_id,
      name: group.name,
      today,
      builtIn: group.built_in === 1,
      projects,
    }
    sidebarLayout.push(entry)
    groupReferences.push({
      groupId: group.group_id,
      name: group.name,
      today,
      builtIn: group.built_in === 1,
    })
  }
  return { sidebarLayout, groupReferences }
}

function sumToday(metrics: readonly ReportMetric[]): ReportMetric {
  let total = 0
  let known = false
  for (const metric of metrics) {
    if (metric.state === 'known') {
      total += metric.value
      known = true
    }
  }
  return known ? { state: 'known', value: total } : { state: 'unknown' }
}

function nextGroupId(): string {
  return `grp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function assertGroupId(value: string): void {
  if (!idPattern.test(value)) {
    throw new Error('分组无效')
  }
}

function assertProjectId(value: string): void {
  if (!idPattern.test(value)) {
    throw new Error('目标项目无效')
  }
}
