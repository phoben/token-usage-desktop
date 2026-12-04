import assert from 'node:assert/strict'
import test from 'node:test'
import { ALL_SCOPE, groupFilterId, parseScopeFilter, scopeToQuery } from './scope-filter'

test('parseScopeFilter recognizes all, group, and project scopes', () => {
  assert.deepEqual(parseScopeFilter(ALL_SCOPE), { kind: 'all' })
  assert.deepEqual(parseScopeFilter(groupFilterId('custom-1')), { kind: 'group', groupId: 'custom-1' })
  assert.deepEqual(parseScopeFilter('repo:aoy'), { kind: 'project', projectId: 'repo:aoy' })
  assert.deepEqual(parseScopeFilter('group:'), { kind: 'project', projectId: 'group:' })
})

test('scopeToQuery keeps groupId and projectId mutually exclusive', () => {
  assert.deepEqual(scopeToQuery(ALL_SCOPE), { projectId: null, groupId: null })
  assert.deepEqual(scopeToQuery(groupFilterId('g1')), { projectId: null, groupId: 'g1' })
  assert.deepEqual(scopeToQuery('repo:aoy'), { projectId: 'repo:aoy', groupId: null })
})