import { NumberFlowGroup } from '@number-flow/react'
import { Button, Segmented } from 'antd'
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react'
import { LedgerViewTransition } from './LedgerViewTransition'
import { DownloadIcon, ShareIcon } from './icons'
import { SharePosterOverlay } from './SharePosterOverlay'
import { AssignmentDialog } from './AssignmentDialog'
import { LedgerTable } from './LedgerTable'
import { OverviewDashboard } from './OverviewDashboard'
import { MetricStrip } from './MetricStrip'
import { ProjectSidebar } from './ProjectSidebar'
import { DateRangeCapsule } from './DateRangeCapsule'
import { ReportRefreshShell } from './ReportRefreshShell'
import { ScopeTrendCard } from './ScopeTrendCard'
import { LedgerTableSkeleton, MetricStripSkeleton, OverviewDashboardSkeleton, ScopeTrendSkeleton } from './ReportSkeleton'
import { SettingsDialog } from './SettingsDialog'
import { UpdateNoticeCard } from './UpdateNoticeCard'
import { useAppUpdate } from './useAppUpdate'
import { sidebarLayout } from './sidebar-layout'
import { StatusBar } from './StatusBar'
import { TitleBar } from './TitleBar'
import { useLedgerReport } from './useLedgerReport'
import { useSidebarFrame } from './useSidebarFrame'
import { WindowChrome } from './window-frame'
import { WorkspacePathList } from './WorkspacePathList'

export function UsageLedgerScreen(): ReactElement {
  const ledger = useLedgerReport()
  const [shareOpen, setShareOpen] = useState(false)
  const appUpdate = useAppUpdate()
  const sidebar = useSidebarFrame()
  const dragging = useRef(false)
  const [draggingUi, setDraggingUi] = useState(false)

  function onResizePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragging.current = true
    setDraggingUi(true)
  }

  function onResizePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!dragging.current) {
      return
    }
    const surface = event.currentTarget.closest('.window-surface')
    const left = surface instanceof HTMLElement ? surface.getBoundingClientRect().left : 0
    sidebar.dragTo(event.clientX - left)
  }

  function stopResize(): void {
    dragging.current = false
    sidebar.finishDrag()
    setDraggingUi(false)
  }

  return (
    <WindowChrome>
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--chrome)] text-[var(--fg)]">
      <TitleBar
        updateSnapshot={appUpdate.snapshot}
        updateButtonVisible={appUpdate.hasAvailable || appUpdate.busy}
        onStartUpdate={appUpdate.startUpdate}
        onRefresh={ledger.refreshNow}
        refreshBusy={ledger.refreshBusy}
        onOpenSettings={ledger.openSettings}
      />
      <NumberFlowGroup>
      <div className="flex min-h-0 flex-1">
        <div
          className={`h-full shrink-0 overflow-hidden ${draggingUi ? '' : 'transition-[width] duration-300 ease-out motion-reduce:transition-none'}`}
          style={{ width: sidebar.width }}
        >
          <ProjectSidebar
            sidebarLayout={ledger.sidebarLayout}
            projectReferences={ledger.projectReferences}
            activeId={ledger.projectFilter}
            pendingCount={ledger.pendingCount}
            backfillBanner={ledger.backfillBanner}
            collapsed={sidebar.collapsed}
            narrow={sidebar.narrowWindow}
            onSelect={ledger.setProjectFilter}
            onLayoutChange={ledger.applySidebarLayout}
            onCreateGroup={ledger.createGroup}
            onDeleteGroup={ledger.deleteGroup}
            excludedDirectories={ledger.excludedDirectories}
            onExcludeProjectWorkspaces={ledger.excludeProjectWorkspaces}
            onOpenAssignment={ledger.openAssignment}
          />
        </div>
        {sidebar.narrowWindow ? null : (
          <div
            className={`sidebar-resize${draggingUi ? ' is-active' : ''}`}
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
          >
            <span className="sidebar-resize-hit" />
            <span className="sidebar-resize-line" />
          </div>
        )}
        <main className="scrollable min-h-0 min-w-0 flex-1 overflow-auto rounded-tl-2xl bg-[var(--surface-warm)] px-[clamp(20px,3.3vw,52px)] pt-7 pb-6" style={{ scrollbarGutter: 'stable' }}>
            <div className="mx-auto flex min-h-full w-full max-w-[1430px] flex-col">
              <LedgerViewTransition viewKey={ledger.isOverview ? 'overview' : 'ledger'}>
                <>
                  <div className="page-head page-head-overview">
                    <div className="page-head-main">
                      <h1 className="m-0 mb-1.5 text-[30px] leading-tight tracking-[-0.035em]">{ledger.pageTitle}</h1>
                      {ledger.pageSubtitle.length > 0 ? (
                        <p className="m-0 text-[13px] leading-relaxed text-[var(--muted)]">{ledger.pageSubtitle}</p>
                      ) : null}
                    </div>
                    <div className="page-head-actions">
                      <DateRangeCapsule
                        dateLabel={ledger.dateLabel}
                        dateStart={ledger.dateStart}
                        dateEnd={ledger.dateEnd}
                        today={ledger.today}
                        pending={ledger.reportRefreshing}
                        onDateRange={ledger.setDateRange}
                      />
                      <Button
                        type="text"
                        className="overview-export grid h-9 w-9 shrink-0 place-items-center p-0 text-[var(--muted)] hover:text-[var(--fg)]"
                        icon={<ShareIcon className="h-[15px] w-[15px]" />}
                        aria-label="分享当前范围"
                        title="分享当前范围"
                        onClick={() => setShareOpen(true)}
                      />
                      {ledger.isOverview ? null : (
                        <Button
                          type="text"
                          className="overview-export grid h-9 w-9 shrink-0 place-items-center p-0 text-[var(--muted)] hover:text-[var(--fg)]"
                          icon={<DownloadIcon className="h-[15px] w-[15px]" />}
                          aria-label="导出当前范围"
                          title="导出当前范围"
                          onClick={ledger.exportCurrent}
                        />
                      )}
                    </div>
                  </div>
                  <div className={`mt-6${ledger.reportRefreshing ? ' ledger-metrics-stale' : ''}`}>
                    {ledger.reportInitialLoad ? <MetricStripSkeleton /> : <MetricStrip totals={ledger.ledger.totals} />}
                  </div>
                  <ReportRefreshShell pending={ledger.reportRefreshing}>
                    <div className="mt-6">
                      {ledger.reportInitialLoad ? (
                        ledger.isOverview ? (
                          <OverviewDashboardSkeleton />
                        ) : (
                          <>
                            <ScopeTrendSkeleton />
                            <div className="mt-6">
                              <LedgerTableSkeleton />
                            </div>
                          </>
                        )
                      ) : ledger.isOverview ? (
                        <OverviewDashboard
                          view={ledger.overview}
                          dateLabel={ledger.dateLabel}
                          onSelectScope={ledger.setProjectFilter}
                        />
                      ) : (
                        <>
                          <ScopeTrendCard trend={ledger.scopeTrend} />
                          <div className="mt-6">
                            {ledger.isMultiDayRange ? (
                              <Segmented
                                className="mb-4"
                                value={ledger.ledgerLayout}
                                options={[
                                  { label: '结构明细', value: 'structure' },
                                  { label: '按日汇总', value: 'daily' },
                                ]}
                                onChange={(value) => {
                                  if (value === 'structure' || value === 'daily') {
                                    ledger.setLedgerLayout(value)
                                  }
                                }}
                              />
                            ) : null}
                            <LedgerTable
                              ledger={ledger.ledger}
                              expandedKeys={ledger.expandedKeys}
                              onToggle={ledger.toggleExpanded}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </ReportRefreshShell>
                  <WorkspacePathList paths={ledger.pageWorkspacePaths} />
                  {ledger.ledger.exclusionNote !== null ? (
                    <p className="ledger-exclusion-foot">{ledger.ledger.exclusionNote}</p>
                  ) : null}
                </>
              </LedgerViewTransition>
            </div>
          <AssignmentDialog
            open={ledger.assignmentOpen}
            records={ledger.pending}
            projects={ledger.assignmentProjects}
            total={ledger.pendingTotal}
            selectedIds={ledger.selectedAssignmentIds}
            target={ledger.assignmentTarget}
            remember={ledger.rememberWorkspace}
            showHidden={ledger.assignmentShowHidden}
            onClose={ledger.closeAssignment}
            onToggle={ledger.toggleAssignment}
            onTarget={ledger.setAssignmentTarget}
            onRemember={ledger.setRememberWorkspace}
            onShowHidden={ledger.setAssignmentShowHidden}
            onHideSelected={ledger.hideSelectedAssignments}
            onConfirm={ledger.confirmAssignment}
          />
          <SettingsDialog
            open={ledger.settingsOpen}
            startupEnabled={ledger.startupEnabled}
            scanMode={ledger.scanMode}
            timeZone={ledger.timeZone}
            excludedDirectories={ledger.excludedDirectories}
            settingsGroups={ledger.settingsGroups}
            sourceStatuses={ledger.sourceStatuses}
            appVersion={appUpdate.snapshot.currentVersion}
            updateActionLabel={appUpdate.actionLabel}
            updateHint={appUpdate.hint}
            updateBusy={appUpdate.busy}
            onUpdateAction={appUpdate.runAction}
            onClose={ledger.closeSettings}
            onToggleStartup={ledger.toggleStartup}
            onScanMode={ledger.chooseScanMode}
            onAddExcluded={ledger.addExcludedDirectories}
            onRemoveExcluded={ledger.removeExcludedDirectory}
            onCreateGroup={ledger.createGroup}
            onDeleteGroup={ledger.deleteGroup}
          />
        </main>
      </div>
      </NumberFlowGroup>
      <UpdateNoticeCard
        open={appUpdate.noticeOpen}
        snapshot={appUpdate.snapshot}
        onDismiss={appUpdate.dismissNotice}
        onUpdate={appUpdate.startUpdate}
      />
      <StatusBar status={ledger.ledgerStatus} error={ledger.statusError} />
      {shareOpen ? (
        <SharePosterOverlay
          poster={ledger.sharePoster}
          fileName={`用量-${ledger.dateStart.format('YYYY-MM-DD')}_${ledger.dateEnd.format('YYYY-MM-DD')}.png`}
          onClose={() => setShareOpen(false)}
        />
      ) : null}
    </div>
    </WindowChrome>
  )
}
