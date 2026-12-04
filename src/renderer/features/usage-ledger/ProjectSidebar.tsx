import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { Tooltip } from 'antd'
import { projectInitial, projectMarkColor } from './sidebar-layout'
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

type IndicatorBox = {
  x: number
  y: number
  width: number
  height: number
  ready: boolean
}

export function ProjectSidebar({
  projects,
  activeId,
  pendingCount,
  collapsed,
  onSelect,
  onOpenAssignment,
}: ProjectSidebarProps): ReactElement {
  const navRef = useRef<HTMLElement>(null)
  const [indicator, setIndicator] = useState<IndicatorBox>({ x: 0, y: 0, width: 0, height: 0, ready: false })
  const [motion, setMotion] = useState(false)

  useLayoutEffect(() => {
    const nav = navRef.current
    if (nav === null) {
      return
    }
    const measure = (): void => {
      const current = nav.querySelector<HTMLElement>('[aria-current="page"]')
      if (current === null) {
        return
      }
      const navRect = nav.getBoundingClientRect()
      const rect = current.getBoundingClientRect()
      setIndicator({
        x: rect.left - navRect.left + nav.scrollLeft,
        y: rect.top - navRect.top + nav.scrollTop,
        width: rect.width,
        height: rect.height,
        ready: true,
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    for (const item of nav.querySelectorAll('[data-project-id]')) {
      observer.observe(item)
    }
    return () => {
      observer.disconnect()
    }
  }, [activeId, collapsed, projects])

  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      setMotion(true)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [])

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
    <aside className="sidebar-pane flex h-full min-h-0 flex-col bg-[#07080a] px-2 pt-4 pb-3 text-[#cecece]">
      <nav
        ref={navRef}
        className="project-list scrollable relative flex min-h-0 flex-1 flex-col content-start gap-1 overflow-auto"
        aria-label="按项目筛选"
        onKeyDown={onKeyDown}
      >
        <span
          aria-hidden
          className={`pointer-events-none absolute top-0 left-0 rounded-xl border-l-[3px] border-solid border-[#57c1ff] bg-[color-mix(in_oklch,#57c1ff_16%,#121417)] ${motion ? 'transition-[transform,width,height,opacity] duration-300 ease-out motion-reduce:transition-none' : ''}`}
          style={{
            width: indicator.width,
            height: indicator.height,
            transform: `translate(${indicator.x}px, ${indicator.y}px)`,
            opacity: indicator.ready ? 1 : 0,
          }}
        />
        {projects.map((project) => (
          <ProjectItem key={project.id} project={project} active={project.id === activeId} collapsed={collapsed} onSelect={onSelect} />
        ))}
      </nav>
      {pendingCount > 0 ? <PendingItem count={pendingCount} collapsed={collapsed} onOpen={onOpenAssignment} /> : null}
    </aside>
  )
}

function ProjectItem({
  project,
  active,
  collapsed,
  onSelect,
}: {
  project: SidebarProject
  active: boolean
  collapsed: boolean
  onSelect: (projectId: string) => void
}): ReactElement {
  return (
    <Tooltip title={collapsed ? project.name : undefined} placement="right">
      <div className={`project-row group relative z-10 ${active ? 'text-[#f9f9f9]' : 'text-[#cecece]'}`}>
        <button
          type="button"
          data-project-id={project.id}
          className="absolute inset-0 z-20 rounded-lg bg-transparent"
          aria-label={project.name}
          aria-current={active ? 'page' : undefined}
          onClick={() => {
            onSelect(project.id)
          }}
        >
          <span className="sr-only">{project.name}</span>
        </button>
        <span className="project-balance" />
        <ProjectMark name={project.name} />
        <span className="project-title text-[13px] leading-5 font-semibold">{project.name}</span>
        <span className="project-gap" />
        <span className="project-today relative z-30">
          <TokenAmount value={project.today} tone="chrome" size="cell" missingTitle="历史回填中，暂无完整统计" />
        </span>
        <span className="project-balance" />
      </div>
    </Tooltip>
  )
}

function ProjectMark({ name }: { name: string }): ReactElement {
  return (
    <span
      aria-hidden
      className="project-mark grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-transparent text-[13px] font-semibold text-[#f7f7f7]"
      style={{ backgroundColor: projectMarkColor(name) }}
    >
      {projectInitial(name)}
    </span>
  )
}

function PendingItem({ count, collapsed, onOpen }: { count: number; collapsed: boolean; onOpen: () => void }): ReactElement {
  return (
    <Tooltip title={collapsed ? `待归属提醒 · ${count} 项` : undefined} placement="right">
      <button type="button" className="pending-card" aria-haspopup="dialog" aria-label={`管理 ${count} 条待归属记录`} onClick={onOpen}>
        <span className="pending-card-copy">
          <span className="pending-card-title">待归属提醒</span>
          <span className="pending-card-hint">这些用量还没写入项目</span>
        </span>
        <span className="pending-card-count">{count}</span>
      </button>
    </Tooltip>
  )
}
