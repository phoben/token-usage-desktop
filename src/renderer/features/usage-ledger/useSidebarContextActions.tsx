import { App, Input } from 'antd'
import { useCallback, useRef, type ReactElement } from 'react'
import type { SidebarContextAction } from './sidebar-context-menu'

type SidebarContextHandlers = {
  readonly onCreateGroup: (name: string) => void
  readonly onDeleteGroup: (groupId: string) => void
  readonly onMoveProject: (projectId: string, targetGroupId: string) => void
  readonly onExcludeProject: (projectId: string, name: string, paths: readonly string[]) => void
}

export function useSidebarContextActions(handlers: SidebarContextHandlers): (action: SidebarContextAction) => void {
  const { modal, message } = App.useApp()
  const nameDraft = useRef('')

  const promptCreateGroup = useCallback((): void => {
    nameDraft.current = ''
    modal.confirm({
      title: '新建分组',
      okText: '创建',
      cancelText: '取消',
      content: (
        <CreateGroupFields
          onChange={(value) => {
            nameDraft.current = value
          }}
        />
      ),
      onOk: () => {
        const trimmed = nameDraft.current.trim()
        if (trimmed.length === 0) {
          message.warning('请输入分组名称')
          return Promise.reject(new Error('empty'))
        }
        handlers.onCreateGroup(trimmed)
      },
    })
  }, [handlers, message, modal])

  const confirmExcludeProject = useCallback(
    (projectId: string, name: string, paths: readonly string[]): void => {
      modal.confirm({
        title: `排除项目「${name}」？`,
        okText: '排除',
        okButtonProps: { danger: true },
        cancelText: '取消',
        content: (
          <div>
            <p className="m-0 mb-3 text-[13px] leading-relaxed text-[var(--muted)]">
              确认后，下列 {String(paths.length)} 个工作区将加入排除名单，不再采集也不再出现在账本中。
            </p>
            <ul className="m-0 max-h-48 list-none overflow-auto rounded-lg border border-[var(--line)] p-2">
              {paths.map((workspace) => (
                <li key={workspace} className="truncate font-mono text-[11px] leading-5 text-[var(--fg-2)]" title={workspace}>
                  {workspace}
                </li>
              ))}
            </ul>
          </div>
        ),
        onOk: () => {
          handlers.onExcludeProject(projectId, name, paths)
        },
      })
    },
    [handlers, modal],
  )

  const confirmDeleteGroup = useCallback(
    (groupId: string, name: string): void => {
      modal.confirm({
        title: `删除分组「${name}」？`,
        content: '组内仓库将移入默认分组。',
        okText: '删除',
        okButtonProps: { danger: true },
        cancelText: '取消',
        onOk: () => {
          handlers.onDeleteGroup(groupId)
        },
      })
    },
    [handlers, modal],
  )

  return useCallback(
    (action: SidebarContextAction) => {
      if (action.type === 'create-group') {
        promptCreateGroup()
        return
      }
      if (action.type === 'delete-group') {
        confirmDeleteGroup(action.groupId, action.name)
        return
      }
      if (action.type === 'exclude-project') {
        if (action.paths.length === 0) {
          message.info('没有可排除的工作区路径')
          return
        }
        confirmExcludeProject(action.projectId, action.name, action.paths)
        return
      }
      if (action.type === 'move-project') {
        handlers.onMoveProject(action.projectId, action.targetGroupId)
        message.success(`已移动到「${action.targetName}」`)
      }
    },
    [confirmDeleteGroup, confirmExcludeProject, handlers, message, promptCreateGroup],
  )
}

function CreateGroupFields({ onChange }: { onChange: (value: string) => void }): ReactElement {
  return (
    <div className="pt-1">
      <p className="m-0 mb-3 text-[13px] leading-relaxed text-[var(--muted)]">新分组会出现在侧栏，可把仓库拖入或通过右键移入。</p>
      <Input
        autoFocus
        aria-label="分组名称"
        placeholder="分组名称"
        maxLength={40}
        onChange={(event) => {
          onChange(event.target.value)
        }}
        onPressEnter={(event) => {
          event.stopPropagation()
        }}
      />
    </div>
  )
}