import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { SidebarContextMenu } from './SidebarContextMenu'
import { sidebarContextMenuItems, type SidebarContextAction } from './sidebar-context-menu'
import { absoluteWorkspacePaths, workspacePathsToExclude } from './project-workspace-paths'
import { moveProjectInLayout } from './sidebar-layout-mutations'
import { useSidebarContextActions } from './useSidebarContextActions'
import type { ProjectGroupLayoutPatch, SidebarGroupEntry } from '@shared/contracts/project-groups'
import type { ReportProjectReference } from '@shared/contracts/usage-report'
import { resolveIndicatorTarget } from './sidebar-indicator'
import { ALL_SCOPE, groupFilterId, parseScopeFilter } from './scope-filter'
import { projectInitial, projectMarkColor } from './sidebar-layout'
import { sidebarTipLines } from './sidebar-tip'
import { TokenAmount } from './TokenAmount'
import { FlowCount } from './overview-primitives'
import { BackfillSidebarCard } from './BackfillSidebarCard'
import type { BackfillBannerModel } from './backfill-banner'
import { ChevronIcon, OverviewIcon } from './icons'

const expandedStorageKey = 'ledger-group-expanded'

const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
})

/** 指针所在项优先，避免拖仓库时误命中外层分组容器。 */
const sidebarCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args)
  if (pointerHits.length > 0) {
    return pointerHits
  }
  return closestCenter(args)
}

type ProjectSidebarProps = {
  sidebarLayout: readonly SidebarGroupEntry[]
  projectReferences: readonly ReportProjectReference[]
  activeId: string
  pendingCount: number
  backfillBanner: BackfillBannerModel | null
  collapsed: boolean
  narrow: boolean
  onSelect: (filterId: string) => void
  onLayoutChange: (patch: ProjectGroupLayoutPatch) => void
  onCreateGroup: (name: string) => void
  onDeleteGroup: (groupId: string) => void
  excludedDirectories: readonly string[]
  onExcludeProjectWorkspaces: (paths: readonly string[], projectId?: string) => void
  onOpenAssignment: () => void
}

type IndicatorBox = {
  x: number
  y: number
  width: number
  height: number
  ready: boolean
}

type LayoutDraft = {
  readonly groupId: string
  readonly name: string
  readonly today: SidebarGroupEntry['today']
  readonly builtIn: boolean
  readonly projectIds: readonly string[]
}

function groupDragId(groupId: string): string {
  return `group:${groupId}`
}

function projectDragId(projectId: string): string {
  return `project:${projectId}`
}

function parseDragId(id: string): { readonly kind: 'group'; readonly groupId: string } | { readonly kind: 'project'; readonly projectId: string } | null {
  if (id.startsWith('group:')) {
    return { kind: 'group', groupId: id.slice('group:'.length) }
  }
  if (id.startsWith('project:')) {
    return { kind: 'project', projectId: id.slice('project:'.length) }
  }
  return null
}

export function ProjectSidebar({
  sidebarLayout,
  projectReferences,
  activeId,
  pendingCount,
  backfillBanner,
  collapsed,
  narrow,
  onSelect,
  onLayoutChange,
  onCreateGroup,
  onDeleteGroup,
  excludedDirectories,
  onExcludeProjectWorkspaces,
  onOpenAssignment,
}: ProjectSidebarProps): ReactElement {
  const dragDisabled = collapsed || narrow
  const navRef = useRef<HTMLElement>(null)
  const [indicator, setIndicator] = useState<IndicatorBox>({ x: 0, y: 0, width: 0, height: 0, ready: false })
  const [motion, setMotion] = useState(false)
  const [layoutDraft, setLayoutDraft] = useState<readonly LayoutDraft[]>(() => toLayoutDraft(sidebarLayout))
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => readExpandedGroups())
  const [activeDragId, setActiveDragId] = useState<string | null>(null)
  const [dragOverlayWidth, setDragOverlayWidth] = useState<number | null>(null)

  useEffect(() => {
    setLayoutDraft(toLayoutDraft(sidebarLayout))
  }, [sidebarLayout])

  useEffect(() => {
    if (layoutDraft.length === 0) {
      return
    }
    let hasStorage = false
    try {
      hasStorage = localStorage.getItem(expandedStorageKey) !== null
    } catch {
      hasStorage = false
    }
    if (!hasStorage) {
      setExpandedGroups(new Set(layoutDraft.map((group) => group.groupId)))
    }
  }, [layoutDraft])

  const referenceById = useMemo(() => new Map(projectReferences.map((project) => [project.projectId, project])), [projectReferences])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const groupSortableIds = useMemo(() => layoutDraft.map((group) => groupDragId(group.groupId)), [layoutDraft])

  const toggleExpanded = useCallback((groupId: string): void => {
    setExpandedGroups((current) => {
      const next = new Set(current)
      if (next.has(groupId)) {
        next.delete(groupId)
      } else {
        next.add(groupId)
      }
      writeExpandedGroups(next)
      return next
    })
  }, [])

  const commitLayout = useCallback(
    (next: readonly LayoutDraft[]): void => {
      setLayoutDraft(next)
      onLayoutChange({
        groups: next.map((group) => ({
          groupId: group.groupId,
          projectIds: [...group.projectIds],
        })),
      })
    },
    [onLayoutChange],
  )

  const runContextAction = useSidebarContextActions({
    onCreateGroup,
    onDeleteGroup,
    onMoveProject: (projectId, targetGroupId) => {
      const next = moveProjectInLayout(layoutDraft, projectId, targetGroupId)
      if (next !== layoutDraft) {
        commitLayout(next)
      }
    },
    onExcludeProject: (projectId, _name, paths) => {
      onExcludeProjectWorkspaces(paths, projectId)
    },
  })

  const menuGroups = useMemo(
    () => layoutDraft.map((group) => ({ groupId: group.groupId, name: group.name, builtIn: group.builtIn })),
    [layoutDraft],
  )

  const contextMenuDisabled = dragDisabled || activeDragId !== null

  const onDragStart = useCallback((event: DragStartEvent): void => {
    setActiveDragId(String(event.active.id))
    const measured = event.active.rect.current
    const rect = measured === null ? null : (measured.initial ?? measured.translated)
    setDragOverlayWidth(rect?.width ?? null)
  }, [])

  const onDragEnd = useCallback(
    (event: DragEndEvent): void => {
      setActiveDragId(null)
      setDragOverlayWidth(null)
      const { active, over } = event
      if (over === null || active.id === over.id) {
        return
      }
      const activeItem = parseDragId(String(active.id))
      const overItem = parseDragId(String(over.id))
      if (activeItem === null || overItem === null) {
        return
      }
      if (activeItem.kind === 'group' && overItem.kind === 'group') {
        const oldIndex = layoutDraft.findIndex((group) => group.groupId === activeItem.groupId)
        const newIndex = layoutDraft.findIndex((group) => group.groupId === overItem.groupId)
        if (oldIndex < 0 || newIndex < 0) {
          return
        }
        commitLayout(arrayMove([...layoutDraft], oldIndex, newIndex))
        return
      }
      if (activeItem.kind === 'project') {
        const source = findProjectLocation(layoutDraft, activeItem.projectId)
        if (source === null) {
          return
        }
        if (overItem.kind === 'project') {
          const target = findProjectLocation(layoutDraft, overItem.projectId)
          if (target === null) {
            return
          }
          if (source.groupId === target.groupId) {
            const next = layoutDraft.map((group) =>
              group.groupId === source.groupId
                ? { ...group, projectIds: arrayMove([...group.projectIds], source.index, target.index) }
                : group,
            )
            commitLayout(next)
            return
          }
        }
        const targetGroupId =
          overItem.kind === 'group' ? overItem.groupId : findProjectLocation(layoutDraft, overItem.projectId)?.groupId
        if (targetGroupId === undefined) {
          return
        }
        const targetIndex =
          overItem.kind === 'project'
            ? (findProjectLocation(layoutDraft, overItem.projectId)?.index ?? -1)
            : (layoutDraft.find((group) => group.groupId === targetGroupId)?.projectIds.length ?? 0)
        if (targetIndex < 0) {
          return
        }
        const next = layoutDraft.map((group) => ({ ...group, projectIds: [...group.projectIds] }))
        const sourceGroup = next[source.groupIndex]
        if (sourceGroup === undefined) {
          return
        }
        sourceGroup.projectIds.splice(source.index, 1)
        const targetGroupIndex = next.findIndex((group) => group.groupId === targetGroupId)
        const targetGroup = next[targetGroupIndex]
        if (targetGroup === undefined) {
          return
        }
        const insertAt = source.groupIndex === targetGroupIndex && source.index < targetIndex ? targetIndex - 1 : targetIndex
        targetGroup.projectIds.splice(Math.max(0, insertAt), 0, activeItem.projectId)
        commitLayout(next)
      }
    },
    [commitLayout, layoutDraft],
  )

  useLayoutEffect(() => {
    const nav = navRef.current
    if (nav === null) {
      return
    }
    const measure = (): void => {
      const indicatorId = resolveIndicatorTarget(activeId, layoutDraft, expandedGroups)
      const current = nav.querySelector<HTMLElement>(`[data-indicator-id="${globalThis.CSS.escape(indicatorId)}"]`)
      if (current === null) {
        setIndicator((prev) => ({ ...prev, ready: false }))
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
    for (const item of nav.querySelectorAll('[data-sidebar-item]')) {
      observer.observe(item)
    }
    return () => {
      observer.disconnect()
    }
  }, [activeId, collapsed, layoutDraft, expandedGroups])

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
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-sidebar-item]')
    const target = event.key === 'Home' ? buttons[0] : buttons[buttons.length - 1]
    if (target === undefined) {
      return
    }
    event.preventDefault()
    target.focus()
  }

  return (
    <aside className="sidebar-pane flex h-full min-h-0 w-full min-w-0 flex-col bg-[var(--chrome)] px-2 pt-4 pb-3 text-[var(--chrome-text-2)]">
      <OverviewCard active={activeId === ALL_SCOPE} onSelect={onSelect} />
      <nav
        ref={navRef}
        className="project-list scrollable relative flex min-h-0 flex-1 flex-col content-start gap-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]"
        aria-label="按项目筛选"
        onKeyDown={onKeyDown}
      >
        <span
          aria-hidden
          className={`pointer-events-none absolute top-0 left-0 rounded-xl border-l-[3px] border-solid border-[#57c1ff] bg-[var(--chrome-selected)] ${motion && activeDragId === null ? 'transition-[transform,width,height,opacity] duration-300 ease-out motion-reduce:transition-none' : ''}`}
          style={{
            width: indicator.width,
            height: indicator.height,
            transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
            opacity: indicator.ready && activeDragId === null ? 1 : 0,
          }}
        />
        <DndContext
          sensors={sensors}
          collisionDetection={sidebarCollisionDetection}
          modifiers={[restrictToVerticalAxis]}
          onDragStart={onDragStart}
          onDragCancel={() => {
            setActiveDragId(null)
            setDragOverlayWidth(null)
          }}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={groupSortableIds} strategy={verticalListSortingStrategy}>
            {layoutDraft.map((group) => (
              <GroupSection
                key={group.groupId}
                group={group}
                referenceById={referenceById}
                activeId={activeId}
                expanded={expandedGroups.has(group.groupId)}
                dragDisabled={dragDisabled}
                onToggleExpanded={toggleExpanded}
                onSelect={onSelect}
                menuGroups={menuGroups}
                excludedDirectories={excludedDirectories}
                contextMenuDisabled={contextMenuDisabled}
                onContextAction={runContextAction}
              />
            ))}
          </SortableContext>
          <DragOverlay dropAnimation={null} modifiers={[restrictToVerticalAxis]}>
            {activeDragId !== null ? (
              <DragPreview
                id={activeDragId}
                width={dragOverlayWidth}
                layoutDraft={layoutDraft}
                referenceById={referenceById}
                expandedGroups={expandedGroups}
                activeId={activeId}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      </nav>
      <div className="sidebar-foot shrink-0">
        <BackfillSidebarCard model={backfillBanner} />
        {pendingCount > 0 ? <PendingItem count={pendingCount} collapsed={collapsed} onOpen={onOpenAssignment} /> : null}
      </div>
    </aside>
  )
}

function OverviewCard({
  active,
  onSelect,
}: {
  active: boolean
  onSelect: (filterId: string) => void
}): ReactElement {
  return (
    <button
      type="button"
      data-project-id={ALL_SCOPE}
      className={`overview-card${active ? ' is-active' : ''}`}
      aria-label="打开用量概览"
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        onSelect(ALL_SCOPE)
      }}
    >
      <span className="overview-card-body">
        <span className="overview-card-icon" aria-hidden>
          <OverviewIcon className="h-[19px] w-[19px]" />
        </span>
        <span className="overview-card-copy">
          <span className="overview-card-title">概览</span>
          <span className="overview-card-hint">用量看板与分布</span>
        </span>
      </span>
      <span className="overview-card-chevron" aria-hidden>
        <ChevronIcon className="h-4 w-4" />
      </span>
    </button>
  )
}

function GroupSection({
  group,
  referenceById,
  activeId,
  expanded,
  dragDisabled,
  onToggleExpanded,
  onSelect,
  menuGroups,
  contextMenuDisabled,
  onContextAction,
  excludedDirectories,
}: {
  group: LayoutDraft
  referenceById: ReadonlyMap<string, ReportProjectReference>
  activeId: string
  expanded: boolean
  dragDisabled: boolean
  onToggleExpanded: (groupId: string) => void
  onSelect: (filterId: string) => void
  menuGroups: readonly { groupId: string; name: string; builtIn: boolean }[]
  contextMenuDisabled: boolean
  onContextAction: (action: SidebarContextAction) => void
  excludedDirectories: readonly string[]
}): ReactElement {
  const filterId = groupFilterId(group.groupId)
  const active = activeId === filterId
  const scope = parseScopeFilter(activeId)
  const childSelected =
    !expanded && scope.kind === 'project' && group.projectIds.includes(scope.projectId)
  const highlighted = active || childSelected
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: groupDragId(group.groupId),
    disabled: dragDisabled,
    data: { kind: 'group' as const },
  })
  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0 : 1,
    width: '100%',
  }

  const projectSortableIds = useMemo(() => group.projectIds.map((projectId) => projectDragId(projectId)), [group.projectIds])
  const groupMenu: MenuProps = useMemo(() => {
    const items =
      sidebarContextMenuItems(
        { kind: 'group', groupId: group.groupId, name: group.name, builtIn: group.builtIn },
        menuGroups,
        onContextAction,
      ) ?? []
    return { items }
  }, [group.builtIn, group.groupId, group.name, menuGroups, onContextAction])

  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <SidebarContextMenu menu={groupMenu} disabled={contextMenuDisabled}>
        <div
          ref={setNodeRef}
          style={style}
          data-sidebar-item
          data-indicator-id={filterId}
          className={`group relative z-10 ${dragDisabled ? '' : 'cursor-grab active:cursor-grabbing'}`}
          role="button"
          tabIndex={0}
          aria-label={group.name}
          aria-current={active ? 'page' : undefined}
          onClick={() => {
            onSelect(filterId)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onSelect(filterId)
            }
          }}
          {...(dragDisabled ? {} : { ...attributes, ...listeners })}
        >
          <GroupRowVisual
            name={group.name}
            today={metricNumber(group.today)}
            highlighted={highlighted}
            chevron={
              <button
                type="button"
                className="relative z-30 grid h-8 w-6 shrink-0 place-items-center bg-transparent p-0 text-[var(--muted)]"
                aria-expanded={expanded}
                aria-label={`${expanded ? '收起' : '展开'}${group.name}`}
                onPointerDown={(event) => {
                  event.stopPropagation()
                }}
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleExpanded(group.groupId)
                }}
              >
                <ChevronIcon className={`h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-200 ${expanded ? 'rotate-90' : ''}`} />
              </button>
            }
          />
        </div>
      </SidebarContextMenu>
      {expanded ? (
        <SortableContext items={projectSortableIds} strategy={verticalListSortingStrategy}>
          {group.projectIds.map((projectId) => {
            const reference = referenceById.get(projectId)
            const name = reference?.name ?? projectId
            return (
              <ProjectItem
                key={projectId}
                projectId={projectId}
                name={name}
                today={metricNumber(reference?.today ?? { state: 'unknown' })}
                tip={reference}
                active={activeId === projectId}
                dragDisabled={dragDisabled}
                nested
                groupId={group.groupId}
                onSelect={onSelect}
                menuGroups={menuGroups}
                excludedDirectories={excludedDirectories}
                contextMenuDisabled={contextMenuDisabled}
                onContextAction={onContextAction}
              />
            )
          })}
        </SortableContext>
      ) : null}
    </div>
  )
}

function ProjectItem({
  projectId,
  name,
  today,
  tip,
  active,
  dragDisabled,
  nested,
  onSelect,
  menuGroups,
  contextMenuDisabled,
  onContextAction,
  groupId,
  excludedDirectories,
}: {
  projectId: string
  name: string
  today: number | null
  tip: ReportProjectReference | undefined
  active: boolean
  dragDisabled: boolean
  nested: boolean
  onSelect: (filterId: string) => void
  menuGroups: readonly { groupId: string; name: string; builtIn: boolean }[]
  contextMenuDisabled: boolean
  onContextAction: (action: SidebarContextAction) => void
  groupId: string
  excludedDirectories: readonly string[]
}): ReactElement {
  const excludablePaths = useMemo(() => {
    const paths = absoluteWorkspacePaths(tip?.workspaceLabels ?? [])
    return workspacePathsToExclude(paths, excludedDirectories)
  }, [excludedDirectories, tip?.workspaceLabels])

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: projectDragId(projectId),
    disabled: dragDisabled,
    data: { kind: 'project' as const },
  })
  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0 : 1,
    boxSizing: 'border-box' as const,
    paddingLeft: nested ? 12 : 0,
    width: '100%',
  }

  const projectMenu: MenuProps = useMemo(() => {
    const items =
      sidebarContextMenuItems(
        { kind: 'project', projectId, name, groupId, excludablePaths },
        menuGroups,
        onContextAction,
      ) ?? []
    return { items }
  }, [excludablePaths, groupId, menuGroups, name, onContextAction, projectId])

  const row = (
    <SidebarContextMenu menu={projectMenu} disabled={contextMenuDisabled}>
      <div
        ref={setNodeRef}
        style={style}
        data-sidebar-item
        data-indicator-id={projectId}
        data-project-id={projectId}
        className={`group relative z-10 ${dragDisabled ? '' : 'cursor-grab active:cursor-grabbing'}`}
        {...(dragDisabled ? {} : attributes)}
        role="button"
        tabIndex={0}
        aria-label={name}
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          onSelect(projectId)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onSelect(projectId)
          }
        }}
        onPointerDown={(event) => {
          if (dragDisabled) {
            return
          }
          event.stopPropagation()
          listeners?.onPointerDown?.(event)
        }}
      >
        <ProjectRowVisual name={name} today={today} highlighted={active} />
      </div>
    </SidebarContextMenu>
  )

  if (tip === undefined) {
    return row
  }

  return (
    <Tooltip
      open={isDragging ? false : undefined}
      title={
        <dl className="m-0 grid max-w-72 gap-1.5 py-0.5">
          {sidebarTipLines({
            id: projectId,
            name: tip.name,
            remoteUrl: tip.remoteUrl,
            ownerName: tip.ownerName,
            authorName: tip.authorName,
            authorEmail: tip.authorEmail,
            branchName: tip.branchName,
          }).map((line) => (
            <div key={line.label} className="grid gap-0.5">
              <dt className="text-[10px] leading-4 opacity-60">{line.label}</dt>
              <dd className="m-0 text-[12px] leading-4 break-all">{line.value}</dd>
            </div>
          ))}
        </dl>
      }
      placement="right"
      mouseEnterDelay={0.3}
    >
      {row}
    </Tooltip>
  )
}

function DragPreview({
  id,
  width,
  layoutDraft,
  referenceById,
  expandedGroups,
  activeId,
}: {
  id: string
  width: number | null
  layoutDraft: readonly LayoutDraft[]
  referenceById: ReadonlyMap<string, ReportProjectReference>
  expandedGroups: ReadonlySet<string>
  activeId: string
}): ReactElement | null {
  const parsed = parseDragId(id)
  if (parsed === null) {
    return null
  }
  const shell = (content: ReactElement): ReactElement => (
    <div className="sidebar-drag-overlay pointer-events-none" style={width === null ? undefined : { width }}>
      {content}
    </div>
  )
  if (parsed.kind === 'group') {
    const group = layoutDraft.find((item) => item.groupId === parsed.groupId)
    if (group === undefined) {
      return null
    }
    const filterId = groupFilterId(group.groupId)
    const active = activeId === filterId
    const scope = parseScopeFilter(activeId)
    const childSelected =
      !expandedGroups.has(group.groupId) && scope.kind === 'project' && group.projectIds.includes(scope.projectId)
    return shell(
      <GroupRowVisual
        name={group.name}
        today={metricNumber(group.today)}
        highlighted={active || childSelected}
        chevron={
          <span className="grid h-8 w-6 shrink-0 place-items-center text-[var(--muted)]" aria-hidden>
            <ChevronIcon
              className={`h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-200 ${expandedGroups.has(group.groupId) ? 'rotate-90' : ''}`}
            />
          </span>
        }
      />,
    )
  }
  const reference = referenceById.get(parsed.projectId)
  const name = reference?.name ?? parsed.projectId
  return shell(
    <div style={{ width: '100%', paddingLeft: 12, boxSizing: 'border-box' }}>
      <ProjectRowVisual
        name={name}
        today={metricNumber(reference?.today ?? { state: 'unknown' })}
        highlighted={activeId === parsed.projectId}
      />
    </div>,
  )
}

function GroupRowVisual({
  name,
  today,
  highlighted,
  chevron,
}: {
  name: string
  today: number | null
  highlighted: boolean
  chevron: ReactElement
}): ReactElement {
  return (
    <div className={`project-row relative z-10 ${highlighted ? 'text-[var(--chrome-text)]' : 'text-[var(--chrome-text-2)]'}`}>
      {chevron}
      <span className="project-title text-[13px] leading-5 font-semibold">{name}</span>
      <span className="project-gap" />
      <span className="project-today relative z-30">
        <TokenAmount value={today} tone="chrome" size="cell" missingTitle="历史回填中，暂无完整统计" />
      </span>
      <span className="project-balance" />
    </div>
  )
}

function ProjectRowVisual({
  name,
  today,
  highlighted,
}: {
  name: string
  today: number | null
  highlighted: boolean
}): ReactElement {
  return (
    <div className={`project-row relative z-10 ${highlighted ? 'text-[var(--chrome-text)]' : 'text-[var(--chrome-text-2)]'}`}>
      <span className="project-balance" />
      <ProjectMark name={name} />
      <span className="project-title text-[13px] leading-5 font-semibold">{name}</span>
      <span className="project-gap" />
      <span className="project-today relative z-30">
        <TokenAmount value={today} tone="chrome" size="cell" missingTitle="历史回填中，暂无完整统计" />
      </span>
      <span className="project-balance" />
    </div>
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
    <Tooltip title={collapsed ? `待归属提醒 · ${count} 个工作区` : undefined} placement="right">
      <button type="button" className="pending-card" aria-haspopup="dialog" aria-label={`管理 ${count} 个待归属工作区`} onClick={onOpen}>
        <span className="pending-card-copy">
          <span className="pending-card-title">待归属提醒</span>
          <span className="pending-card-hint">这些用量还没写入项目</span>
        </span>
        <span className="pending-card-count">
          <FlowCount value={count} />
        </span>
      </button>
    </Tooltip>
  )
}

function toLayoutDraft(layout: readonly SidebarGroupEntry[]): LayoutDraft[] {
  return layout.map((group) => ({
    groupId: group.groupId,
    name: group.name,
    today: group.today,
    builtIn: group.builtIn,
    projectIds: group.projects.map((project) => project.projectId),
  }))
}

function findProjectLocation(
  layout: readonly LayoutDraft[],
  projectId: string,
): { readonly groupIndex: number; readonly index: number; readonly groupId: string } | null {
  for (let groupIndex = 0; groupIndex < layout.length; groupIndex += 1) {
    const group = layout[groupIndex]
    if (group === undefined) {
      continue
    }
    const index = group.projectIds.indexOf(projectId)
    if (index >= 0) {
      return { groupIndex, index, groupId: group.groupId }
    }
  }
  return null
}

function metricNumber(metric: { readonly state: string; readonly value?: number }): number | null {
  return metric.state === 'known' ? (metric.value ?? null) : null
}

function readExpandedGroups(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(expandedStorageKey)
    if (raw === null) {
      return new Set()
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return new Set()
    }
    return new Set(parsed.filter((item): item is string => typeof item === 'string'))
  } catch {
    return new Set()
  }
}

function writeExpandedGroups(groups: ReadonlySet<string>): void {
  try {
    localStorage.setItem(expandedStorageKey, JSON.stringify([...groups]))
  } catch {
    // 偏好写不进本地存储时忽略。
  }
}