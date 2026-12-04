import assert from 'node:assert/strict'
import test from 'node:test'
import { absoluteWorkspacePaths, workspacePathsToExclude } from './project-workspace-paths'

test('absoluteWorkspacePaths keeps only absolute labels', () => {
  assert.deepEqual(absoluteWorkspacePaths(['D:/work/a', '目录 ab12', 'E:\\repo']), ['D:/work/a', 'E:\\repo'])
})

test('workspacePathsToExclude skips paths already covered by exclusion roots', () => {
  const paths = ['D:/work/a', 'D:/work/b', 'E:/other']
  assert.deepEqual(workspacePathsToExclude(paths, ['D:/work']), ['E:/other'])
})