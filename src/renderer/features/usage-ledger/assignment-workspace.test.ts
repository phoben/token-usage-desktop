import assert from 'node:assert/strict'
import test from 'node:test'
import {
  aggregateAssignmentRecords,
  eventIdsForWorkspaceSelection,
  markWorkspacesHidden,
  removeAssignedWorkspaces,
  workspaceGroupKey,
} from './assignment-workspace'
import type { AssignmentRecord } from './types'

function record(partial: Partial<AssignmentRecord> & Pick<AssignmentRecord, 'id'>): AssignmentRecord {
  return {
    name: 'Codex',
    tool: 'Codex',
    model: 'gpt-5',
    workspace: '主目录',
    workspacePath: 'D:/sample/main',
    sessionLabel: '默认标题',
    statDay: '2026-12-04',
    occurredAt: '2026-12-04T10:00:00.000Z',
    hidden: false,
    input: 10,
    output: 1,
    cache: 0,
    durationMs: 100,
    total: 11,
    assignedTo: null,
    ...partial,
  }
}

test('assignment workspaces group by directory path and sum usage', () => {
  const rows = aggregateAssignmentRecords([
    record({ id: 'a', occurredAt: '2026-12-04T12:00:00.000Z', sessionLabel: '第二条', total: 20, input: 20 }),
    record({ id: 'b', occurredAt: '2026-12-04T08:00:00.000Z', sessionLabel: '第一条', total: 11, input: 11 }),
    record({
      id: 'c',
      workspace: '克隆',
      workspacePath: 'D:/sample/clone',
      sessionLabel: '克隆会话',
      total: 5,
      input: 5,
    }),
  ])
  assert.equal(rows.length, 2)
  const main = rows.find((row) => row.workspacePath === 'D:/sample/main')
  assert.ok(main !== undefined)
  assert.equal(main.recordCount, 2)
  assert.equal(main.sessionLabel, '第一条')
  assert.equal(main.total, 31)
  assert.deepEqual(main.eventIds, ['b', 'a'])
  assert.equal(workspaceGroupKey(record({ id: 'x', workspacePath: 'D:/sample/main' })), 'path:D:/sample/main')
})

test('assigned workspaces are removed optimistically', () => {
  const records = [
    record({ id: 'a' }),
    record({ id: 'b', occurredAt: '2026-12-04T11:00:00.000Z' }),
    record({ id: 'c', workspacePath: 'D:/sample/clone' }),
  ]
  const rows = aggregateAssignmentRecords(records)
  const selected = new Set([rows[0]?.id ?? ''])
  const remaining = removeAssignedWorkspaces(records, selected)
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0]?.id, 'c')
})

test('hidden workspaces stay in list when showing suppressed rows', () => {
  const records = [
    record({ id: 'a' }),
    record({ id: 'b', occurredAt: '2026-12-04T11:00:00.000Z' }),
    record({ id: 'c', workspacePath: 'D:/sample/clone' }),
  ]
  const rows = aggregateAssignmentRecords(records)
  const selected = new Set([rows[0]?.id ?? ''])
  const hidden = markWorkspacesHidden(records, selected)
  assert.equal(hidden.length, 3)
  assert.equal(hidden.filter((item) => item.hidden).length, 2)
  assert.equal(hidden.find((item) => item.id === 'c')?.hidden, false)
})

test('assignment workspace selection expands to event ids', () => {
  const records = [
    record({ id: 'a' }),
    record({ id: 'b', occurredAt: '2026-12-04T11:00:00.000Z' }),
    record({ id: 'c', workspacePath: 'D:/sample/clone' }),
  ]
  const rows = aggregateAssignmentRecords(records)
  const selected = new Set([rows[0]?.id ?? ''])
  assert.deepEqual(eventIdsForWorkspaceSelection(records, selected), ['a', 'b'])
})

test('one workspace selection can expand beyond the legacy 100-event IPC cap', () => {
  const records = Array.from({ length: 120 }, (_, index) =>
    record({ id: `event-${index}`, occurredAt: `2026-12-04T${String(10 + (index % 10)).padStart(2, '0')}:00:00.000Z` }),
  )
  const rows = aggregateAssignmentRecords(records)
  assert.equal(rows.length, 1)
  const selected = new Set([rows[0]?.id ?? ''])
  assert.equal(eventIdsForWorkspaceSelection(records, selected).length, 120)
})