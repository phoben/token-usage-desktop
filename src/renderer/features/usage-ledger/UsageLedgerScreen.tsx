import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react'
import { AssignmentDialog } from './AssignmentDialog'
import { LedgerTable } from './LedgerTable'
import { MetricStrip } from './MetricStrip'
import { ProjectSidebar } from './ProjectSidebar'
import { ReportToolbar } from './ReportToolbar'
import { SettingsDialog } from './SettingsDialog'
import { sidebarLayout } from './sidebar-layout'
import { StatusBar } from './StatusBar'
import { TitleBar } from './TitleBar'
import { useLedgerPrototype } from './useLedgerPrototype'
import { useSidebarFrame } from './useSidebarFrame'

export function UsageLedgerScreen(): ReactElement {
  const prototype = useLedgerPrototype()
  const sidebar = useSidebarFrame()
  const dragging = useRef(false)
  const [draggingUi, setDraggingUi] = useState(false)
  const sidebarProjects = [
    { id: 'all', name: '全部', today: prototype.todayTotal('all') },
    ...prototype.projects
      .filter((project) => project.id !== 'unassigned')
      .map((project) => ({ id: project.id, name: project.name, today: prototype.todayTotal(project.id) })),
  ]

  function onResizePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragging.current = true
    setDraggingUi(true)
  }

  function onResizePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!dragging.current) {
      return
    }
    sidebar.dragTo(event.clientX)
  }

  function stopResize(): void {
    dragging.current = false
    setDraggingUi(false)
  }

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-[#07080a] text-[var(--fg)]">
      <TitleBar onOpenSettings={prototype.openSettings} />
      <div className="flex min-h-0 flex-1">
        <div className="h-full shrink-0" style={{ width: sidebar.width }}>
          <ProjectSidebar
            projects={sidebarProjects}
            activeId={prototype.projectFilter}
            pendingCount={prototype.pending.length}
            collapsed={sidebar.collapsed}
            onSelect={prototype.setProjectFilter}
            onOpenAssignment={prototype.openAssignment}
          />
        </div>
        {sidebar.narrowWindow ? null : (
          <div
            className={`relative w-[5px] shrink-0 cursor-col-resize touch-none ${draggingUi ? 'bg-[#57c1ff]/40' : 'bg-[#101111] hover:bg-[#57c1ff]/40'}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="调整侧边栏宽度"
            aria-valuemin={sidebarLayout.collapsedWidth}
            aria-valuemax={sidebarLayout.expandedMax}
            aria-valuenow={sidebar.width}
            tabIndex={0}
            onPointerDown={onResizePointerDown}
            onPointerMove={onResizePointerMove}
            onPointerUp={stopResize}
            onPointerCancel={stopResize}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
                return
              }
              event.preventDefault()
              sidebar.nudge(event.key === 'ArrowRight' ? 16 : -16)
            }}
          />
        )}
        <main className="scrollable min-h-0 min-w-0 flex-1 overflow-auto rounded-tl-2xl bg-[var(--surface-warm)] px-[clamp(20px,3.3vw,52px)] pt-7 pb-6" style={{ scrollbarGutter: 'stable' }}>
          <div className="mx-auto max-w-[1430px]">
            <h1 className="m-0 mb-1.5 text-[30px] leading-tight tracking-[-0.035em]">本机 Token 用量报表</h1>
            <p className="m-0 text-[13px] leading-relaxed text-[var(--muted)]">查看本机 AI 工具的 Token 用量，按项目、工作区、工具和模型逐层核对。</p>
            <ReportToolbar
              dateLabel={prototype.dateLabel}
              dateStart={prototype.dateStart}
              dateEnd={prototype.dateEnd}
              toolFilter={prototype.toolFilter}
              modelFilter={prototype.modelFilter}
              onDateRange={prototype.setDateRange}
              onToolFilter={prototype.setToolFilter}
              onModelFilter={prototype.setModelFilter}
              onExport={prototype.explainExport}
            />
            <MetricStrip totals={prototype.ledger.totals} />
            <LedgerTable ledger={prototype.ledger} scopeLabel={prototype.scopeLabel} expandedKeys={prototype.expandedKeys} onToggle={prototype.toggleExpanded} />
          </div>
          <AssignmentDialog
            open={prototype.assignmentOpen}
            records={prototype.pending}
            total={prototype.pendingTotal}
            selectedIds={prototype.selectedAssignmentIds}
            target={prototype.assignmentTarget}
            remember={prototype.rememberWorkspace}
            onClose={prototype.closeAssignment}
            onToggle={prototype.toggleAssignment}
            onTarget={prototype.setAssignmentTarget}
            onRemember={prototype.setRememberWorkspace}
            onConfirm={prototype.confirmAssignment}
          />
          <SettingsDialog open={prototype.settingsOpen} startupEnabled={prototype.startupEnabled} onClose={prototype.closeSettings} onToggleStartup={prototype.toggleStartup} />
        </main>
      </div>
      <StatusBar />
    </div>
  )
}
