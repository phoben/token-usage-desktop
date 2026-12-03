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
import { useLedgerReport } from './useLedgerReport'
import { useSidebarFrame } from './useSidebarFrame'

export function UsageLedgerScreen(): ReactElement {
  const ledger = useLedgerReport()
  const sidebar = useSidebarFrame()
  const dragging = useRef(false)
  const [draggingUi, setDraggingUi] = useState(false)
  const sidebarProjects = ledger.sidebarProjects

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
    sidebar.finishDrag()
    setDraggingUi(false)
  }

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-[#07080a] text-[var(--fg)]">
      <TitleBar onOpenSettings={ledger.openSettings} />
      <div className="flex min-h-0 flex-1">
        <div
          className={`h-full shrink-0 overflow-hidden ${draggingUi ? '' : 'transition-[width] duration-300 ease-out motion-reduce:transition-none'}`}
          style={{ width: sidebar.width }}
        >
          <ProjectSidebar
            projects={sidebarProjects}
            activeId={ledger.projectFilter}
            pendingCount={ledger.pending.length}
            collapsed={sidebar.collapsed}
            onSelect={ledger.setProjectFilter}
            onOpenAssignment={ledger.openAssignment}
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
              dateLabel={ledger.dateLabel}
              dateStart={ledger.dateStart}
              dateEnd={ledger.dateEnd}
              today={ledger.today}
              toolFilter={ledger.toolFilter}
              modelFilter={ledger.modelFilter}
              toolOptions={ledger.toolOptions}
              modelOptions={ledger.modelOptions}
              toolIcon={ledger.toolIcon}
              onDateRange={ledger.setDateRange}
              onToolFilter={ledger.setToolFilter}
              onModelFilter={ledger.setModelFilter}
              onExport={ledger.exportCurrent}
            />
            <MetricStrip totals={ledger.ledger.totals} />
            <LedgerTable ledger={ledger.ledger} scopeLabel={ledger.scopeLabel} expandedKeys={ledger.expandedKeys} onToggle={ledger.toggleExpanded} />
          </div>
          <AssignmentDialog
            open={ledger.assignmentOpen}
            records={ledger.pending}
            projects={ledger.assignmentProjects}
            total={ledger.pendingTotal}
            selectedIds={ledger.selectedAssignmentIds}
            target={ledger.assignmentTarget}
            remember={ledger.rememberWorkspace}
            onClose={ledger.closeAssignment}
            onToggle={ledger.toggleAssignment}
            onTarget={ledger.setAssignmentTarget}
            onRemember={ledger.setRememberWorkspace}
            onConfirm={ledger.confirmAssignment}
          />
          <SettingsDialog open={ledger.settingsOpen} startupEnabled={ledger.startupEnabled} timeZone={ledger.timeZone} onClose={ledger.closeSettings} onToggleStartup={ledger.toggleStartup} />
        </main>
      </div>
      <StatusBar detail={ledger.statusDetail} />
    </div>
  )
}
