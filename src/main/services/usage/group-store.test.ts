import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import test from 'node:test'
import type { ReportProjectReference } from '../../../shared/contracts/usage-report'
import { DEFAULT_GROUP_ID } from '../../../shared/contracts/project-groups'
import {
  applyProjectGroupLayout,
  buildSidebarLayout,
  createProjectGroup,
  deleteProjectGroup,
  readGroupMemberIds,
} from './group-store'

test('create and delete a custom group moves members back to default', () => {
  const db = openFixture()
  seedProject(db, 'aoy', DEFAULT_GROUP_ID, 0)
  seedProject(db, 'demo', DEFAULT_GROUP_ID, 1)

  const customId = createProjectGroup(db, '业务线')
  db.prepare('UPDATE projects SET group_id = ?, sidebar_position = 0 WHERE project_id = ?').run(customId, 'aoy')
  assert.ok(readGroupMemberIds(db, customId).has('aoy'))

  deleteProjectGroup(db, customId)
  assert.equal(readGroupMemberIds(db, customId).size, 0)
  assert.ok(readGroupMemberIds(db, DEFAULT_GROUP_ID).has('aoy'))
})

test('apply layout preserves every project exactly once', () => {
  const db = openFixture()
  seedProject(db, 'aoy', DEFAULT_GROUP_ID, 0)
  seedProject(db, 'demo', DEFAULT_GROUP_ID, 1)
  const customId = createProjectGroup(db, '客户端')

  applyProjectGroupLayout(db, {
    groups: [
      { groupId: customId, projectIds: ['demo'] },
      { groupId: DEFAULT_GROUP_ID, projectIds: ['aoy'] },
    ],
  })

  assert.deepEqual([...readGroupMemberIds(db, customId)], ['demo'])
  assert.deepEqual([...readGroupMemberIds(db, DEFAULT_GROUP_ID)], ['aoy'])
})

test('buildSidebarLayout maps references into groups', () => {
  const db = openFixture()
  seedProject(db, 'aoy', DEFAULT_GROUP_ID, 0)
  const references: ReportProjectReference[] = [
    {
      projectId: 'aoy',
      name: '奥芸',
      today: { state: 'known', value: 42 },
      remoteUrl: null,
      ownerName: null,
      authorName: null,
      authorEmail: null,
      branchName: null,
      workspaceLabels: [],
      excludedWorkspaceLabels: [],
    },
  ]

  const layout = buildSidebarLayout(db, references)
  assert.equal(layout.sidebarLayout.length, 1)
  assert.equal(layout.sidebarLayout[0]?.groupId, DEFAULT_GROUP_ID)
  assert.equal(layout.sidebarLayout[0]?.projects[0]?.projectId, 'aoy')
  assert.equal(layout.groupReferences[0]?.today.state, 'known')
})

function openFixture(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE project_groups (
      group_id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      position INTEGER NOT NULL,
      built_in INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO project_groups (group_id, name, position, built_in) VALUES ('default', '默认分组', 0, 1);
    CREATE TABLE projects (
      project_id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      group_id TEXT NOT NULL DEFAULT 'default',
      sidebar_position INTEGER NOT NULL DEFAULT 0
    );
  `)
  return db
}

function seedProject(db: Database.Database, projectId: string, groupId: string, position: number): void {
  db.prepare('INSERT INTO projects (project_id, name, group_id, sidebar_position) VALUES (?, ?, ?, ?)').run(
    projectId,
    projectId,
    groupId,
    position,
  )
}