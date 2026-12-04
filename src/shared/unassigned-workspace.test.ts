import assert from 'node:assert/strict'
import test from 'node:test'
import { countUnassignedWorkspaces, unassignedWorkspaceKey } from './unassigned-workspace'

test('unassigned workspace keys prefer absolute path', () => {
  assert.equal(
    unassignedWorkspaceKey({ workspacePath: 'D:/bots/a', workspaceName: 'a', fallbackId: 'one' }),
    'path:D:/bots/a',
  )
  assert.equal(
    countUnassignedWorkspaces([
      { workspacePath: 'D:/bots/a', workspaceName: 'a', fallbackId: 'one' },
      { workspacePath: 'D:/bots/a', workspaceName: 'a', fallbackId: 'two' },
      { workspacePath: 'D:/bots/b', workspaceName: 'b', fallbackId: 'three' },
    ]),
    2,
  )
})