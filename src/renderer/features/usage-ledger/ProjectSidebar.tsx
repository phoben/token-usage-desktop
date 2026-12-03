import type { KeyboardEvent, ReactElement } from 'react'
import { Tooltip } from 'antd'
import { projectInitial } from './sidebar-layout'
import { TokenAmount } from './TokenAmount'

export type SidebarProject = {
  id: string
  name: string
  today: number | null
}

type ProjectSidebarProps = {
  projects: readonly SidebarProject[]
  activeId: string
  pendingCount: number
  collapsed: boolean
  onSelect: (projectId: string) => void
  onOpenAssignment: () => void
}

export function ProjectSidebar({
  projects,
  activeId,
  pendingCount,
  collapsed,
  onSelect,
  onOpenAssignment,
}: ProjectSidebarProps): ReactElement {
  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key !== 'Home' && event.key !== 'End') {
      return
    }
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-project-id]')
    const target = event.key === 'Home' ? buttons[0] : buttons[buttons.length - 1]
    if (target === undefined) {
      return
    }
    event.preventDefault()
    target.focus()
  }

  return (
    <aside className={`flex h-full min-h-0 flex-col bg-[#07080a] text-[#cecece] ${collapsed ? 'items-center px-2 pt-4 pb-3' : 'px-2.5 pt-[18px] pb-3.5'}`}>
      <nav
        className={`project-list scrollable flex min-h-0 flex-1 flex-col overflow-auto ${collapsed ? 'w-full items-center gap-2' : 'content-start gap-1'}`}
        aria-label="按项目筛选"
        onKeyDown={onKeyDown}
        style={{ scrollbarGutter: 'stable' }}
      >
        {projects.map((project) =>
          collapsed ? (
            <CollapsedProject key={project.id} project={project} active={project.id === activeId} onSelect={onSelect} />
          ) : (
            <ExpandedProject key={project.id} project={project} active={project.id === activeId} onSelect={onSelect} />
          ),
        )}
      </nav>
      {pendingCount > 0 ? (
        collapsed ? (
          <CollapsedPending count={pendingCount} onOpen={onOpenAssignment} />
        ) : (
          <ExpandedPending count={pendingCount} onOpen={onOpenAssignment} />
        )
      ) : null}
    </aside>
  )
}

function ExpandedProject({
  project,
  active,
  onSelect,
}: {
  project: SidebarProject
  active: boolean
  onSelect: (projectId: string) => void
}): ReactElement {
  return (
    <div className={`overflow-hidden rounded-lg whitespace-nowrap ${active ? 'bg-white/[0.07] text-[#f9f9f9] shadow-[inset_2px_0_0_#57c1ff]' : 'text-[#cecece] hover:bg-white/[0.07] hover:text-[#f9f9f9]'}`}>
      <button
        type="button"
        data-project-id={project.id}
        className="flex h-11 w-full items-center px-3 text-left text-[13px] font-semibold"
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          onSelect(project.id)
        }}
      >
        <span className="truncate">{project.name}</span>
      </button>
      <div className="mini-metrics px-3 pb-2.5">
        <MiniMetric label="今日" value={project.today} />
        <MiniMetric label="本周" value={null} />
        <MiniMetric label="总量" value={null} />
      </div>
    </div>
  )
}

function CollapsedProject({
  project,
  active,
  onSelect,
}: {
  project: SidebarProject
  active: boolean
  onSelect: (projectId: string) => void
}): ReactElement {
  return (
    <Tooltip title={project.name} placement="right">
      <button
        type="button"
        data-project-id={project.id}
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg text-sm font-semibold ${active ? 'bg-white/10 text-[#f9f9f9] shadow-[inset_2px_0_0_#57c1ff]' : 'bg-white/[0.04] text-[#cecece] hover:bg-white/10 hover:text-[#f9f9f9]'}`}
        aria-label={project.name}
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          onSelect(project.id)
        }}
      >
        {projectInitial(project.name)}
      </button>
    </Tooltip>
  )
}

function ExpandedPending({ count, onOpen }: { count: number; onOpen: () => void }): ReactElement {
  return (
    <button
      type="button"
      className="mt-auto w-full shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left whitespace-nowrap text-[#f9f9f9] hover:border-white/20 hover:bg-white/10"
      aria-haspopup="dialog"
      aria-label={`管理 ${count} 条待归属记录`}
      onClick={onOpen}
    >
      <span className="flex items-center gap-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warn)]" />
        <strong className="text-xs font-semibold">待归属提醒</strong>
        <span className="ml-auto font-mono text-[11px] font-medium text-[var(--warn)]">{count} 项</span>
      </span>
      <small className="mt-1.5 ml-[15px] block text-[10px] text-[#9c9c9d]">点击管理与分配</small>
    </button>
  )
}

function CollapsedPending({ count, onOpen }: { count: number; onOpen: () => void }): ReactElement {
  return (
    <Tooltip title={`待归属提醒 · ${count} 项`} placement="right">
      <button
        type="button"
        className="relative mt-3 grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-[#f9f9f9] hover:border-white/20 hover:bg-white/10"
        aria-haspopup="dialog"
        aria-label={`管理 ${count} 条待归属记录`}
        onClick={onOpen}
      >
        <span className="text-sm font-semibold">待</span>
        <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-[#101111] px-1 text-center font-mono text-[10px] leading-4 text-[var(--warn)]">{count}</span>
      </button>
    </Tooltip>
  )
}

function MiniMetric({ label, value }: { label: string; value: number | null }): ReactElement {
  return (
    <span className="mini-metric min-w-0 overflow-hidden rounded-[5px] bg-white/[0.04] px-1 py-1 text-left whitespace-nowrap" title={value === null ? '历史回填中，暂无完整统计' : undefined}>
      <span className="mb-0.5 block truncate text-[10px] leading-tight text-[#9c9c9d]">{label}</span>
      <span className="block truncate text-[#cecece]">
        {value === null ? (
          <TokenAmount value={null} tone="chrome" size="mini" missingTitle="历史回填中，暂无完整统计" />
        ) : (
          <TokenAmount value={value} tone="chrome" size="mini" />
        )}
      </span>
    </span>
  )
}
