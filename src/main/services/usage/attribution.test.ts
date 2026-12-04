import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeByRepository, projectForNewRecord, rememberSelected, type WorkspaceEvidence } from './attribution'
import { preferredDirectoryLabel } from './assignment-store'

const sameRepo = 'sample-repo'

test('a placeholder directory label yields to the stored working directory', () => {
  assert.equal(preferredDirectoryLabel('目录 fa48', 'D:/sample/aoy-erp'), 'D:/sample/aoy-erp')
  assert.equal(preferredDirectoryLabel('D:/sample/worktree', 'D:/sample/other'), 'D:/sample/worktree')
  assert.equal(preferredDirectoryLabel('目录 7753', null), '目录 7753')
})

test('one repository with four directories becomes one project', () => {
  const merged = mergeByRepository([
    item('main', evidence('dir-main', '主目录', sameRepo)),
    item('worktree-a', evidence('dir-wt-a', '工作区一', sameRepo)),
    item('worktree-b', evidence('dir-wt-b', '工作区二', sameRepo)),
    item('clone', evidence('dir-clone', '克隆', sameRepo)),
  ])
  assert.equal(merged.projects.length, 1)
  assert.equal(merged.unassignedIds.length, 0)
  assert.deepEqual(
    merged.projects[0]?.directories.map((directory) => directory.label),
    ['主目录', '工作区一', '工作区二', '克隆'],
  )
  assert.deepEqual(merged.projects[0]?.ids, ['main', 'worktree-a', 'worktree-b', 'clone'])
})

test('same name, same path, or missing repository identity stays unmerged', () => {
  const merged = mergeByRepository([
    item('named-a', evidence('dir-a', '同名项目', 'repo-a')),
    item('named-b', evidence('dir-b', '同名项目', 'repo-b')),
    item('path-known', evidence('dir-shared', '主目录', sameRepo)),
    item('path-unknown', evidence('dir-shared', '主目录', null)),
    item('missing-a', evidence('dir-shared', '同名项目', null)),
    item('missing-b', evidence('dir-other', '同名项目', null)),
  ])
  assert.deepEqual(
    merged.projects.map((project) => project.projectId),
    ['repo:repo-a', 'repo:repo-b', `repo:${sameRepo}`],
  )
  assert.deepEqual(merged.unassignedIds, ['path-unknown', 'missing-a', 'missing-b'])
  assert.deepEqual(merged.projects.find((project) => project.projectId === `repo:${sameRepo}`)?.ids, ['path-known'])
})

test('remember maps only a later record with the same repository identity', () => {
  const historical = [
    { id: 'selected', repoId: sameRepo, projectId: null as string | null, usage: 110 },
    { id: 'unselected', repoId: sameRepo, projectId: null as string | null, usage: 109 },
  ]
  const before = historical.reduce((sum, record) => sum + record.usage, 0)
  const selected = historical.filter((record) => record.id === 'selected')
  const memory = rememberSelected(selected, 'sample-project', [])
  const afterSelection = historical.map((record) =>
    selected.some((item) => item.id === record.id) ? { ...record, projectId: 'sample-project' } : record,
  )
  assert.equal(afterSelection.find((record) => record.id === 'unselected')?.projectId, null)
  assert.equal(
    projectForNewRecord(evidence('dir-main', '主目录', sameRepo), memory),
    'sample-project',
  )
  assert.equal(projectForNewRecord(evidence('dir-main', '主目录', null), memory), null)
  assert.equal(afterSelection.reduce((sum, record) => sum + record.usage, 0), before)
})

function item(id: string, evidence: WorkspaceEvidence): { id: string; evidence: WorkspaceEvidence } {
  return { id, evidence }
}

function evidence(directoryKey: string, label: string, repoId: string | null): WorkspaceEvidence {
  return { directoryKey, label, repoId }
}
