import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveIndicatorTarget } from './sidebar-indicator'

test('collapsed group shows indicator on the group row when a child project is selected', () => {
  const target = resolveIndicatorTarget(
    'repo-a',
    [{ groupId: 'g1', projectIds: ['repo-a', 'repo-b'] }],
    new Set(),
  )
  assert.equal(target, 'group:g1')
})

test('expanded group keeps indicator on the selected project', () => {
  const target = resolveIndicatorTarget(
    'repo-a',
    [{ groupId: 'g1', projectIds: ['repo-a'] }],
    new Set(['g1']),
  )
  assert.equal(target, 'repo-a')
})
