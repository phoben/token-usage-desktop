import assert from 'node:assert/strict'
import test from 'node:test'
import { moveProjectInLayout } from './sidebar-layout-mutations'

test('moveProjectInLayout moves a repository to the end of another group', () => {
  const layout = [
    { groupId: 'default', projectIds: ['a', 'b'] },
    { groupId: 'custom', projectIds: ['c'] },
  ] as const
  const next = moveProjectInLayout(layout, 'b', 'custom')
  assert.deepEqual(next[0]?.projectIds, ['a'])
  assert.deepEqual(next[1]?.projectIds, ['c', 'b'])
})

test('moveProjectInLayout ignores no-op moves', () => {
  const layout = [{ groupId: 'default', projectIds: ['a'] }] as const
  const next = moveProjectInLayout(layout, 'a', 'default')
  assert.equal(next, layout)
})