import type { MenuProps } from 'antd'

export type SidebarMenuGroup = {
  readonly groupId: string
  readonly name: string
  readonly builtIn: boolean
}

export type SidebarContextTarget =
  | {
      readonly kind: 'group'
      readonly groupId: string
      readonly name: string
      readonly builtIn: boolean
    }
  | {
      readonly kind: 'project'
      readonly projectId: string
      readonly name: string
      readonly groupId: string
      readonly excludablePaths: readonly string[]
    }

export type SidebarContextAction =
  | { readonly type: 'create-group' }
  | { readonly type: 'delete-group'; readonly groupId: string; readonly name: string }
  | { readonly type: 'move-project'; readonly projectId: string; readonly targetGroupId: string; readonly targetName: string }
  | { readonly type: 'exclude-project'; readonly projectId: string; readonly name: string; readonly paths: readonly string[] }

export function sidebarContextMenuItems(
  target: SidebarContextTarget,
  groups: readonly SidebarMenuGroup[],
  run: (action: SidebarContextAction) => void,
): NonNullable<MenuProps['items']> {
  if (target.kind === 'group') {
    return groupMenuItems(target, run)
  }
  return projectMenuItems(target, groups, run)
}

function groupMenuItems(
  target: Extract<SidebarContextTarget, { kind: 'group' }>,
  run: (action: SidebarContextAction) => void,
): NonNullable<MenuProps['items']> {
  const items: NonNullable<MenuProps['items']> = [
    {
      key: 'create-group',
      label: '新建分组',
      onClick: () => {
        run({ type: 'create-group' })
      },
    },
  ]
  if (!target.builtIn) {
    items.push(
      { type: 'divider' },
      {
        key: 'delete-group',
        label: '删除分组',
        danger: true,
        onClick: () => {
          run({ type: 'delete-group', groupId: target.groupId, name: target.name })
        },
      },
    )
  }
  return items
}

function projectMenuItems(
  target: Extract<SidebarContextTarget, { kind: 'project' }>,
  groups: readonly SidebarMenuGroup[],
  run: (action: SidebarContextAction) => void,
): NonNullable<MenuProps['items']> {
  const moveTargets = groups.filter((group) => group.groupId !== target.groupId)
  const items: NonNullable<MenuProps['items']> = [
    {
      key: 'create-group',
      label: '新建分组',
      onClick: () => {
        run({ type: 'create-group' })
      },
    },
  ]
  if (moveTargets.length > 0) {
    items.push({
      key: 'move-project',
      label: '移动到分组',
      children: moveTargets.map((group) => ({
        key: `move:${group.groupId}`,
        label: group.name,
        onClick: () => {
          run({
            type: 'move-project',
            projectId: target.projectId,
            targetGroupId: group.groupId,
            targetName: group.name,
          })
        },
      })),
    })
  }
  items.push({ type: 'divider' })
  items.push({
    key: 'exclude-project',
    label: '排除该项目',
    danger: true,
    disabled: target.excludablePaths.length === 0,
    onClick: () => {
      run({
        type: 'exclude-project',
        projectId: target.projectId,
        name: target.name,
        paths: target.excludablePaths,
      })
    },
  })
  return items
}