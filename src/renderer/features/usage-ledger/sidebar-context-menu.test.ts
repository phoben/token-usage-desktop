import assert from 'node:assert/strict'
import test from 'node:test'
import { sidebarContextMenuItems, type SidebarContextAction } from './sidebar-context-menu'

const groups = [
  { groupId: 'default', name: '默认分组', builtIn: true },
  { groupId: 'custom', name: '香柏', builtIn: false },
] as const

function collectActions(target: Parameters<typeof sidebarContextMenuItems>[0]): SidebarContextAction[] {
  const actions: SidebarContextAction[] = []
  const items = sidebarContextMenuItems(target, groups, (action) => {
    actions.push(action)
  })
  for (const item of items ?? []) {
    if (item && typeof item === 'object' && 'onClick' in item && typeof item.onClick === 'function') {
      item.onClick({} as never)
    }
    if (item && typeof item === 'object' && 'children' in item && Array.isArray(item.children)) {
      for (const child of item.children) {
        if (child && typeof child === 'object' && 'onClick' in child && typeof child.onClick === 'function') {
          child.onClick({} as never)
        }
      }
    }
  }
  return actions
}

test('group menu offers create and delete for custom groups', () => {
  const actions = collectActions({ kind: 'group', groupId: 'custom', name: '香柏', builtIn: false })
  assert.deepEqual(
    actions.map((action) => action.type),
    ['create-group', 'delete-group'],
  )
})

test('built-in group menu cannot delete itself', () => {
  const actions = collectActions({ kind: 'group', groupId: 'default', name: '默认分组', builtIn: true })
  assert.deepEqual(
    actions.map((action) => action.type),
    ['create-group'],
  )
})

test('project menu can move into another group', () => {
  const actions = collectActions({
    kind: 'project',
    projectId: 'repo-a',
    name: 'repo-a',
    groupId: 'default',
    excludablePaths: [],
  })
  assert.equal(
    actions.some((action) => action.type === 'move-project' && action.targetGroupId === 'custom'),
    true,
  )
})

test('project menu offers exclude when workspace paths are available', () => {
  const paths = ['E:\\work\\repo-a']
  const actions = collectActions({
    kind: 'project',
    projectId: 'repo-a',
    name: 'repo-a',
    groupId: 'default',
    excludablePaths: paths,
  })
  const excludeAction = actions.find((action) => action.type === 'exclude-project')
  assert.ok(excludeAction !== undefined && excludeAction.type === 'exclude-project')
  assert.deepEqual(excludeAction.paths, paths)
})