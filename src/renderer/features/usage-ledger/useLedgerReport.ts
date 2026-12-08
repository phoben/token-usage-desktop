import { App } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dayjs, { type Dayjs } from 'dayjs'
import {
  MAX_ASSIGNMENT_EVENT_IDS,
  type AssignmentRequest,
  type ExportResult,
  type SuppressUnassignedRequest,
} from '@shared/contracts/desktop-api'
import { calendarDay, calendarDaySpan } from '@shared/calendar-day'
import { backfillHasPending, type BackfillProgress } from '@shared/contracts/backfill-progress'
import { deriveLedgerStatus, isLedgerStatus, type LedgerStatus } from '@shared/contracts/ledger-status'
import { isToolSourceStatusList, type ToolSourceStatus } from '@shared/contracts/source-status'
import { isScanMode, type ScanMode } from '@shared/contracts/scan-interval'
import type { ProjectGroupLayoutPatch, ReportGroupReference, SidebarGroupEntry } from '@shared/contracts/project-groups'
import type {
  ReportMetric,
  ReportProjectReference,
  ReportQuery,
  ReportSessionNode,
  ReportUsage,
  UnassignedItem,
  UnassignedListRequest,
  UsageReport,
} from '@shared/contracts/usage-report'
import { eventIdsForWorkspaceSelection, markWorkspacesHidden, removeAssignedWorkspaces } from './assignment-workspace'
import { backfillDismissStorageKey, presentBackfillBanner, type BackfillBannerModel } from './backfill-banner'
import {
  describeLiveRange,
  initialLiveDateSelection,
  orderCalendarRange,
  sameCalendarRange,
  type DateSelection,
} from './date-range'
import { reportQueryKey } from './report-query-key'
import { retainReportContext } from './report-context'
import { describeReportHeader, type WorkspacePathItem } from './report-header'
import { presentOverview, presentTrend, type OverviewTrend, type OverviewView } from './present-overview'
import { presentDailyLedger, presentReport } from './present-report'
import { presentSharePoster, type SharePoster } from './present-share'
import { shareLedgerView } from './share-ledger-view'
import { shouldRefreshLedger } from './refresh-visibility'
import { ALL_SCOPE, groupFilterId, scopeToQuery } from './scope-filter'
import type { AssignmentRecord, LedgerView } from './types'

const unknownUsage: ReportUsage = {
  input: { state: 'unknown' },
  output: { state: 'unknown' },
  cache: { state: 'unknown' },
  total: { state: 'unknown' },
  duration: { state: 'unknown' },
}

export type LedgerLayout = 'structure' | 'daily'

export type SettingsGroup = {
  readonly groupId: string
  readonly name: string
  readonly builtIn: boolean
}

export type LedgerReport = {
  sidebarLayout: readonly SidebarGroupEntry[]
  projectReferences: readonly ReportProjectReference[]
  settingsGroups: readonly SettingsGroup[]
  allToday: number | null
  projectFilter: string
  dateLabel: string
  dateStart: Dayjs
  dateEnd: Dayjs
  today: Dayjs
  pageTitle: string
  pageSubtitle: string
  pageWorkspacePaths: readonly WorkspacePathItem[]
  ledger: LedgerView
  overview: OverviewView
  scopeTrend: OverviewTrend
  isOverview: boolean
  isMultiDayRange: boolean
  ledgerLayout: LedgerLayout
  expandedKeys: readonly string[]
  pending: readonly AssignmentRecord[]
  pendingCount: number
  pendingTotal: number | null
  assignmentProjects: readonly { value: string; label: string }[]
  assignmentOpen: boolean
  settingsOpen: boolean
  sourceStatuses: readonly ToolSourceStatus[]
  startupEnabled: boolean
  scanMode: ScanMode
  timeZone: string
  excludedDirectories: readonly string[]
  selectedAssignmentIds: ReadonlySet<string>
  assignmentTarget: string | null
  rememberWorkspace: boolean
  assignmentShowHidden: boolean
  ledgerStatus: LedgerStatus
  statusError: string | null
  backfillBanner: BackfillBannerModel | null
  reportInitialLoad: boolean
  reportRefreshing: boolean
  refreshBusy: boolean
  dismissBackfill: () => void
  setProjectFilter: (projectId: string) => void
  setDateRange: (start: Dayjs, end: Dayjs) => void
  setLedgerLayout: (layout: LedgerLayout) => void
  toggleExpanded: (key: string) => void
  openAssignment: () => void
  closeAssignment: () => void
  toggleAssignment: (id: string) => void
  setAssignmentTarget: (projectId: string | null) => void
  setRememberWorkspace: (remember: boolean) => void
  setAssignmentShowHidden: (show: boolean) => void
  hideSelectedAssignments: () => void
  confirmAssignment: () => void
  refreshNow: () => void
  openSettings: () => void
  closeSettings: () => void
  toggleStartup: () => void
  chooseScanMode: (mode: ScanMode) => void
  addExcludedDirectories: () => void
  removeExcludedDirectory: (directory: string) => void
  excludeProjectWorkspaces: (paths: readonly string[], projectId?: string) => void
  exportCurrent: () => void
  sharePoster: SharePoster
  createGroup: (name: string) => void
  deleteGroup: (groupId: string) => void
  applySidebarLayout: (patch: ProjectGroupLayoutPatch) => void
}

export function useLedgerReport(): LedgerReport {
  const { message } = App.useApp()
  const [now, setNow] = useState(() => new Date())
  const [timeZone, setTimeZone] = useState('Asia/Shanghai')
  const today = useMemo(() => dayjs(calendarDay(now.toISOString(), timeZone)), [now, timeZone])
  const [report, setReport] = useState<UsageReport>(emptyReport)
  const [ledgerStatus, setLedgerStatus] = useState<LedgerStatus>(() =>
    deriveLedgerStatus({ activity: 'idle', backfill: null, reading: true }),
  )
  const [statusError, setStatusError] = useState<string | null>(null)
  const [projectFilter, setProjectFilter] = useState('all')
  const [dateSelection, setDateSelection] = useState<DateSelection>(() => initialLiveDateSelection('Asia/Shanghai'))
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])
  const [ledgerLayout, setLedgerLayout] = useState<LedgerLayout>('structure')
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sourceStatuses, setSourceStatuses] = useState<readonly ToolSourceStatus[]>([])
  const settingsOpenRef = useRef(false)
  const [startupEnabled, setStartupEnabled] = useState(false)
  const [scanMode, setScanMode] = useState<ScanMode>('standard')
  const [excludedDirectories, setExcludedDirectories] = useState<readonly string[]>([])
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<ReadonlySet<string>>(new Set())
  const [assignmentTarget, setAssignmentTarget] = useState<string | null>(null)
  const [rememberWorkspace, setRememberWorkspace] = useState(false)
  const [assignmentShowHidden, setAssignmentShowHidden] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [refreshPaused, setRefreshPaused] = useState(true)
  const [refreshBusy, setRefreshBusy] = useState(false)
  const [sessionCache, setSessionCache] = useState<ReadonlyMap<string, readonly ReportSessionNode[]>>(new Map())
  const restoredRef = useRef(false)
  const [backfill, setBackfill] = useState<BackfillProgress | null>(null)
  const [dismissedWaveId, setDismissedWaveId] = useState<string | null>(() => readDismissedWave())
  const [assignmentItems, setAssignmentItems] = useState<readonly AssignmentRecord[]>([])
  const assignmentMutationRef = useRef(false)
  const [reportReady, setReportReady] = useState(false)
  const reportReadyRef = useRef(false)
  const [reportFetching, setReportFetching] = useState(true)
  const rangeEmptyNotifiedRef = useRef<string | null>(null)
  const ledgerView = useRef<LedgerView | null>(null)
  const liveActions = useRef<{ toggleExpanded: (key: string) => void; exportCurrent: () => void }>({
    toggleExpanded: () => undefined,
    exportCurrent: () => undefined,
  })
  const toggleExpandedStable = useCallback((key: string) => {
    liveActions.current.toggleExpanded(key)
  }, [])
  const exportCurrentStable = useCallback(() => {
    liveActions.current.exportCurrent()
  }, [])

  useEffect(() => {
    const settings = readSettings()
    if (settings === null) {
      return
    }
    void settings.readStartup().then(
      (enabled) => {
        setStartupEnabled(enabled)
      },
      () => {
        setStartupEnabled(false)
      },
    )
    if (settings.readScanMode !== undefined) {
      void settings.readScanMode().then(
        (mode) => {
          if (isScanMode(mode)) {
            setScanMode(mode)
          }
        },
        () => {
          setScanMode('standard')
        },
      )
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function syncPaused(): Promise<void> {
      const active = await readWindowActive()
      const nextPaused = !shouldRefreshLedger(active === true)
      if (!cancelled) {
        setRefreshPaused((wasPaused) => {
          if (wasPaused && !nextPaused) {
            setRefreshTick((value) => value + 1)
          }
          return nextPaused
        })
      }
    }
    function onVisibility(): void {
      void syncPaused()
    }
    void syncPaused()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  useEffect(() => {
    if (restoredRef.current) {
      return
    }
    restoredRef.current = true
    void readPersistedWindowState().then((state) => {
      if (state === null) {
        return
      }
      if (state.projectFilter.length > 0) {
        setProjectFilter(state.projectFilter)
      }
      if (state.startDay.length > 0 && state.endDay.length > 0) {
        const rawStart = dayjs(state.startDay)
        const rawEnd = dayjs(state.endDay)
        if (!rawStart.isValid() || !rawEnd.isValid()) {
          return
        }
        const start = rawStart.isAfter(rawEnd, 'day') ? rawEnd : rawStart
        const end = rawStart.isAfter(rawEnd, 'day') ? rawStart : rawEnd
        setDateSelection({ ...describeLiveRange(start, end, today), start, end })
      }
      if (state.expandedKeys.length > 0) {
        setExpandedKeys([...state.expandedKeys])
      }
    })
  }, [today])

  useEffect(() => {
    function saveState(): void {
      void persistWindowState({
        projectFilter,
        startDay: dateSelection.start.format('YYYY-MM-DD'),
        endDay: dateSelection.end.format('YYYY-MM-DD'),
        expandedKeys,
      })
    }
    window.addEventListener('beforeunload', saveState)
    return () => {
      window.removeEventListener('beforeunload', saveState)
    }
  }, [dateSelection.end, dateSelection.start, expandedKeys, projectFilter])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 60_000)
    return () => {
      window.clearInterval(timer)
    }
  }, [])

  const view = retainReportContext(
    {
      key: dateSelection.key,
      projectFilter,
      expandedKeys,
      startDay: dateSelection.start.format('YYYY-MM-DD'),
      endDay: dateSelection.end.format('YYYY-MM-DD'),
    },
    { now, timeZone },
  )

  const reportRequest = useMemo<ReportQuery>(() => {
    return {
      ...scopeToQuery(projectFilter),
      toolId: null,
      model: null,
      startDay: view.startDay,
      endDay: view.endDay,
      today: view.today,
      timeZone,
    }
  }, [projectFilter, timeZone, view.endDay, view.startDay, view.today])

  const [settledReportRequest, setSettledReportRequest] = useState(reportRequest)
  const reportRequestDebounceSkipRef = useRef(true)
  const reportQueryPending = useMemo(
    () => reportQueryKey(reportRequest) !== reportQueryKey(settledReportRequest),
    [reportRequest, settledReportRequest],
  )
  const reportPending = reportFetching || reportQueryPending
  const reportInitialLoad = !reportReady && reportPending
  const reportRefreshing = reportReady && reportPending

  useEffect(() => {
    if (reportRequestDebounceSkipRef.current) {
      reportRequestDebounceSkipRef.current = false
      return
    }
    const timer = setTimeout(() => {
      setSettledReportRequest(reportRequest)
    }, 180)
    return () => {
      clearTimeout(timer)
    }
  }, [reportRequest])

  useEffect(() => {
    setDateSelection((current) => shiftSelection(current, timeZone, now))
  }, [now, timeZone])

  useEffect(() => {
    const query = readReportQuery()
    if (query === null) {
      setReport(emptyReport())
      setStatusError('未连接主进程账本')
      return
    }
    if (refreshPaused) {
      return
    }
    let cancelled = false
    setReportFetching(true)
    void query(settledReportRequest)
      .then(
        (next) => {
          if (!cancelled) {
            reportReadyRef.current = true
            setReportReady(true)
            setReport(next)
            setTimeZone(next.timeZone)
            setDateSelection((current) => shiftSelection(current, next.timeZone, new Date()))
            setStatusError(null)
          }
        },
        () => {
          if (!cancelled) {
            if (!reportReadyRef.current) {
              setReport(emptyReport())
            }
            setStatusError('账本查询没有完成')
          }
        },
      )
      .finally(() => {
        if (!cancelled) {
          setReportFetching(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [refreshPaused, refreshTick, settledReportRequest])

  const reloadSourceStatuses = useCallback(() => {
    const scan = readScanEvents()
    if (scan?.readSources === undefined) {
      setSourceStatuses([])
      return Promise.resolve()
    }
    return scan.readSources().then(
      (rows) => {
        if (isToolSourceStatusList(rows)) {
          setSourceStatuses(rows)
        }
      },
      () => {
        setSourceStatuses([])
      },
    )
  }, [])

  useEffect(() => {
    settingsOpenRef.current = settingsOpen
  }, [settingsOpen])

  useEffect(() => {
    const scan = readScanEvents()
    if (scan === null) {
      return
    }
    function applyStatus(status: LedgerStatus): void {
      setLedgerStatus(status)
      setBackfill(status.backfill)
      if (status.backfill !== null && !backfillHasPending(status.backfill)) {
        writeDismissedWave(null)
        setDismissedWaveId(null)
      }
    }
    if (scan.readStatus !== undefined) {
      void scan.readStatus().then(
        (status) => {
          if (isLedgerStatus(status)) {
            applyStatus(status)
          }
        },
        () => undefined,
      )
    }
    const stopStatus = scan.onStatus((status) => {
      applyStatus(status)
    })
    const stopUpdated = scan.onUpdated(() => {
      if (!refreshPaused) {
        setRefreshTick((value) => value + 1)
      }
      if (settingsOpenRef.current) {
        void reloadSourceStatuses()
      }
    })
    return () => {
      stopStatus()
      stopUpdated()
    }
  }, [refreshPaused, reloadSourceStatuses])

  const isMultiDayRange = calendarDaySpan(view.startDay, view.endDay) >= 2
  useEffect(() => {
    if (!isMultiDayRange && ledgerLayout !== 'structure') {
      setLedgerLayout('structure')
    }
  }, [isMultiDayRange, ledgerLayout])
  const reportWithSessions = useMemo(() => mergeLoadedSessions(report, sessionCache), [report, sessionCache])
  const presented = useMemo(() => {
    if (isMultiDayRange && ledgerLayout === 'daily') {
      return presentDailyLedger(reportWithSessions, projectFilter)
    }
    return presentReport(reportWithSessions, projectFilter)
  }, [isMultiDayRange, ledgerLayout, projectFilter, reportWithSessions])
  const overview = useMemo(() => presentOverview(report), [report])
  const scopeTrend = useMemo(() => presentTrend(report.dailyTrend), [report.dailyTrend])
  const isOverview = projectFilter === ALL_SCOPE

  useEffect(() => {
    if (!isOverview) {
      return
    }
    if (overview.rangeHasKnownUsage) {
      rangeEmptyNotifiedRef.current = null
      return
    }
    if (overview.latestKnownTrendDay === null) {
      return
    }
    const rangeKey = `${dateSelection.start.format('YYYY-MM-DD')}:${dateSelection.end.format('YYYY-MM-DD')}`
    const notifyKey = `${rangeKey}:${overview.latestKnownTrendDay}`
    if (rangeEmptyNotifiedRef.current === notifyKey) {
      return
    }
    rangeEmptyNotifiedRef.current = notifyKey
    const recent = overview.latestKnownTrendLabel ?? overview.latestKnownTrendDay
    message.info(`${dateSelection.label} 还没有可汇总的用量；最近一次有数据的是 ${recent}`)
  }, [
    dateSelection.end,
    dateSelection.label,
    dateSelection.start,
    isOverview,
    message,
    overview.latestKnownTrendDay,
    overview.latestKnownTrendLabel,
    overview.rangeHasKnownUsage,
  ])
  const ledger = shareLedgerView(ledgerView.current, presented)
  ledgerView.current = ledger
  const pending = assignmentItems
  const pageHeader = useMemo(() => describeReportHeader(projectFilter, report), [projectFilter, report])
  const sharePoster = useMemo(
    () =>
      presentSharePoster({
        report,
        scopeId: projectFilter,
        title: pageHeader.title,
        startDay: dateSelection.start.format('YYYY-MM-DD'),
        endDay: dateSelection.end.format('YYYY-MM-DD'),
      }),
    [dateSelection.end, dateSelection.start, pageHeader.title, projectFilter, report],
  )
  const backfillBanner = useMemo(() => presentBackfillBanner(backfill, dismissedWaveId), [backfill, dismissedWaveId])

  function setDateRange(start: Dayjs, end: Dayjs): void {
    const { start: nextStart, end: nextEnd } = orderCalendarRange(start, end)
    setDateSelection((current) => {
      if (sameCalendarRange(nextStart, nextEnd, current.start, current.end)) {
        return current
      }
      return { ...describeLiveRange(nextStart, nextEnd, today), start: nextStart, end: nextEnd }
    })
  }

  function toggleExpanded(key: string): void {
    setExpandedKeys((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
      if (!current.includes(key) && key.startsWith('tool:')) {
        void loadSessionsForToolKey(key, reportRequest, sessionCache, setSessionCache)
      }
      return next
    })
    requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(`[data-expand-key="${CSS.escape(key)}"]`)?.focus()
    })
  }

  async function reloadAssignmentItems(includeHidden: boolean): Promise<readonly AssignmentRecord[]> {
    const load = readUnassigned()
    if (load === null) {
      return assignmentItems
    }
    const items = await load({ query: reportRequest, includeHidden })
    const mapped = items.map(toAssignment)
    setAssignmentItems(mapped)
    return mapped
  }

  async function reloadReport(): Promise<UsageReport | null> {
    const query = readReportQuery()
    if (query === null) {
      return null
    }
    const next = await query(reportRequest)
    setReport(next)
    setStatusError(null)
    return next
  }

  function openAssignment(): void {
    if (report.unassignedWorkspaceCount === 0) {
      return
    }
    const load = readUnassigned()
    if (load === null) {
      message.info('待归属明细将在 Electron 应用中读取')
      return
    }
    setAssignmentShowHidden(false)
    void load({ query: reportRequest, includeHidden: false }).then(
      (items) => {
        setAssignmentItems(items.map(toAssignment))
        setSelectedAssignmentIds(new Set())
        setAssignmentTarget(null)
        setRememberWorkspace(false)
        setAssignmentOpen(true)
      },
      () => {
        message.error('待归属明细没有读出')
      },
    )
  }

  function confirmAssignment(): void {
    if (assignmentMutationRef.current) {
      return
    }
    const eventIds = eventIdsForWorkspaceSelection(pending, selectedAssignmentIds)
    if (eventIds.length === 0) {
      message.warning('请先选择待归属工作区')
      return
    }
    if (eventIds.length > MAX_ASSIGNMENT_EVENT_IDS) {
      message.warning(`所选工作区共 ${String(eventIds.length)} 条记录，超过单次可处理上限。请减少选择或分批归属。`)
      return
    }
    if (assignmentTarget === null) {
      message.warning('请选择目标项目')
      return
    }
    const assign = readAssignment()
    if (assign === null) {
      message.info('归属修正还没有写入账本，这次不会改变用量。')
      return
    }
    const selected = new Set(selectedAssignmentIds)
    const snapshot = assignmentItems
    const nextItems = removeAssignedWorkspaces(assignmentItems, selected)
    assignmentMutationRef.current = true
    setAssignmentItems(nextItems)
    setSelectedAssignmentIds(new Set())
    if (
      !assignmentShowHidden
      && nextItems.filter((record) => !record.hidden).length === 0
    ) {
      setAssignmentOpen(false)
    }
    const assignment: AssignmentRequest = {
      eventIds: [...eventIds],
      projectId: assignmentTarget,
      remember: rememberWorkspace,
    }
    void assign(assignment).then(
      () => {
        message.success('归属已写入')
        void reloadAssignmentItems(assignmentShowHidden).catch(() => {
          message.error('待归属明细没有读出')
        })
      },
      (error: unknown) => {
        setAssignmentItems(snapshot)
        if (error instanceof Error && error.message.includes('归属记录无效')) {
          message.error('所选工作区记录过多，请减少选择或分批归属')
          return
        }
        if (error instanceof Error && error.message.includes('目标项目无效')) {
          message.error('目标项目无效，请重新选择项目后重试')
          return
        }
        message.error('归属没有写入账本')
      },
    ).finally(() => {
      assignmentMutationRef.current = false
    })
  }

  function chooseScanMode(mode: ScanMode): void {
    const settings = readSettings()
    if (settings === null || settings.setScanMode === undefined) {
      message.info('扫描间隔将在 Electron 应用中生效')
      return
    }
    void settings.setScanMode(mode).then(
      (saved) => {
        if (isScanMode(saved)) {
          setScanMode(saved)
        }
      },
      () => {
        message.error('扫描间隔没有保存')
      },
    )
  }

  function toggleStartup(): void {
    const settings = readSettings()
    if (settings === null) {
      message.info('开机启动将在 Electron 应用中生效')
      return
    }
    void settings.setStartup(!startupEnabled).then(
      (enabled) => {
        setStartupEnabled(enabled)
      },
      () => {
        message.error('开机启动没有写入登录项')
      },
    )
  }

  liveActions.current.toggleExpanded = toggleExpanded
  liveActions.current.exportCurrent = () => {
    if (projectFilter === ALL_SCOPE) {
      return
    }
    const exporter = readReportExport()
    if (exporter === null) {
      message.info('导出将在 Electron 应用中生效')
      return
    }
    void exporter(reportRequest).then(
      (result) => {
        if (result !== null) {
          message.success(`已导出 ${result.fileName}`)
        }
      },
      () => {
        message.error('导出没有写入工作簿')
      },
    )
  }

  function createGroup(name: string): void {
    const groups = readGroupsApi()
    if (groups === null) {
      message.info('分组将在 Electron 应用中生效')
      return
    }
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      message.warning('请输入分组名称')
      return
    }
    void groups.create(trimmed).then(
      async () => {
        await reloadReport()
      },
      () => {
        message.error('分组没有创建')
      },
    )
  }

  function deleteGroup(groupId: string): void {
    const groups = readGroupsApi()
    if (groups === null) {
      message.info('分组将在 Electron 应用中生效')
      return
    }
    void groups.delete(groupId).then(
      async () => {
        if (projectFilter === groupFilterId(groupId)) {
          setProjectFilter(ALL_SCOPE)
        }
        await reloadReport()
      },
      () => {
        message.error('分组没有删除')
      },
    )
  }

  function applySidebarLayout(patch: ProjectGroupLayoutPatch): void {
    const groups = readGroupsApi()
    if (groups === null) {
      return
    }
    void groups.applyLayout(patch).then(
      async () => {
        await reloadReport()
      },
      () => {
        message.error('侧栏布局没有保存')
      },
    )
  }

  return {
    sidebarLayout: report.sidebarLayout,
    projectReferences: report.projectReferences,
    settingsGroups: report.groupReferences.map(toSettingsGroup),
    allToday: metricNumber(report.allToday),
    projectFilter,
    dateLabel: dateSelection.label,
    dateStart: dateSelection.start,
    dateEnd: dateSelection.end,
    today,
    pageTitle: pageHeader.title,
    pageSubtitle: pageHeader.subtitle,
    pageWorkspacePaths: pageHeader.workspacePaths,
    ledger,
    overview,
    scopeTrend,
    isOverview,
    isMultiDayRange,
    ledgerLayout,
    expandedKeys,
    pending,
    pendingCount: report.unassignedWorkspaceCount,
    pendingTotal: metricNumber(report.unassignedUsage.total),
    assignmentProjects: report.projectReferences.map((project) => ({ value: project.projectId, label: project.name })),
    assignmentOpen,
    settingsOpen,
    sourceStatuses,
    startupEnabled,
    scanMode,
    timeZone,
    selectedAssignmentIds,
    assignmentTarget,
    rememberWorkspace,
    assignmentShowHidden,
    ledgerStatus,
    statusError,
    backfillBanner,
    reportInitialLoad,
    reportRefreshing,
    refreshBusy,
    dismissBackfill: () => {
      if (backfill === null) {
        return
      }
      writeDismissedWave(backfill.waveId)
      setDismissedWaveId(backfill.waveId)
    },
    setProjectFilter,
    setDateRange,
    setLedgerLayout,
    toggleExpanded: toggleExpandedStable,
    openAssignment,
    closeAssignment: () => {
      setAssignmentOpen(false)
    },
    toggleAssignment: (id: string) => {
      setSelectedAssignmentIds((current) => {
        const next = new Set(current)
        if (next.has(id)) {
          next.delete(id)
        } else {
          next.add(id)
        }
        return next
      })
    },
    setAssignmentTarget,
    setRememberWorkspace,
    setAssignmentShowHidden: (show: boolean) => {
      setAssignmentShowHidden(show)
      void reloadAssignmentItems(show).catch(() => {
        message.error('待归属明细没有读出')
      })
    },
    hideSelectedAssignments: () => {
      if (assignmentMutationRef.current) {
        return
      }
      const eventIds = eventIdsForWorkspaceSelection(pending, selectedAssignmentIds)
      if (eventIds.length === 0) {
        message.warning('请先选择待归属工作区')
        return
      }
      const suppress = readSuppressUnassigned()
      if (suppress === null) {
        message.info('屏蔽将在 Electron 应用中写入')
        return
      }
      const selected = new Set(selectedAssignmentIds)
      const snapshot = assignmentItems
      const nextItems = assignmentShowHidden
        ? markWorkspacesHidden(assignmentItems, selected)
        : removeAssignedWorkspaces(assignmentItems, selected)
      assignmentMutationRef.current = true
      setAssignmentItems(nextItems)
      setSelectedAssignmentIds(new Set())
      if (
        !assignmentShowHidden
        && nextItems.filter((record) => !record.hidden).length === 0
      ) {
        setAssignmentOpen(false)
      }
      const payload: SuppressUnassignedRequest = { eventIds: [...eventIds] }
      void suppress(payload).then(
        () => {
          void reloadAssignmentItems(assignmentShowHidden).catch(() => {
            message.error('待归属明细没有读出')
          })
        },
        () => {
          setAssignmentItems(snapshot)
          message.error('屏蔽没有写入账本')
        },
      ).finally(() => {
        assignmentMutationRef.current = false
      })
    },
    confirmAssignment,
    openSettings: () => {
      setSettingsOpen(true)
      void reloadSourceStatuses()
      const settings = readSettings()
      if (settings?.readExcludedDirectories !== undefined) {
        void settings.readExcludedDirectories().then(
          (directories) => {
            if (Array.isArray(directories)) {
              setExcludedDirectories(directories.filter((item) => typeof item === 'string'))
            }
          },
          () => {
            message.error('排除目录没有读出')
          },
        )
      }
      const scan = readScan()
      if (scan?.readSources !== undefined) {
        void scan.readSources().then(
          (sources) => {
            if (isToolSourceStatusList(sources)) {
              setSourceStatuses(sources)
            }
          },
          () => {
            message.error('数据来源状态没有读出')
          },
        )
      }
    },
    closeSettings: () => {
      setSettingsOpen(false)
    },
    refreshNow: () => {
      if (refreshBusy) {
        return
      }
      setRefreshBusy(true)
      setRefreshTick((value) => value + 1)
      void reloadSourceStatuses()
      const scan = readScanEvents()
      const refresh = scan?.refreshNow?.() ?? Promise.resolve()
      void refresh
        .then(
          () => {
            message.success('已开始刷新')
          },
          () => {
            message.warning('界面已刷新；后台采集没有启动')
          },
        )
        .finally(() => {
          setRefreshBusy(false)
        })
    },
    toggleStartup,
    chooseScanMode,
    excludedDirectories,
    addExcludedDirectories: () => {
      const settings = readSettings()
      if (settings?.chooseExcludedDirectories === undefined || settings.setExcludedDirectories === undefined) {
        message.info('排除工作区将在 Electron 应用中生效')
        return
      }
      void settings.chooseExcludedDirectories().then(
        async (picked) => {
          if (!Array.isArray(picked) || picked.length === 0) {
            return
          }
          const saved = await settings.setExcludedDirectories?.([...excludedDirectories, ...picked.filter((item) => typeof item === 'string')])
          if (Array.isArray(saved)) {
            setExcludedDirectories(saved.filter((item): item is string => typeof item === 'string'))
            setRefreshTick((value) => value + 1)
          }
        },
        () => {
          message.error('排除目录没有保存')
        },
      )
    },
    removeExcludedDirectory: (directory) => {
      const settings = readSettings()
      if (settings?.setExcludedDirectories === undefined) {
        message.info('排除工作区将在 Electron 应用中生效')
        return
      }
      void settings.setExcludedDirectories(excludedDirectories.filter((item) => item !== directory)).then(
        (saved) => {
          if (Array.isArray(saved)) {
            setExcludedDirectories(saved.filter((item): item is string => typeof item === 'string'))
            setRefreshTick((value) => value + 1)
          }
        },
        () => {
          message.error('排除目录没有保存')
        },
      )
    },
    excludeProjectWorkspaces: (paths, projectId) => {
      if (paths.length === 0) {
        message.info('没有可排除的工作区路径')
        return
      }
      const settings = readSettings()
      if (settings?.setExcludedDirectories === undefined) {
        message.info('排除工作区将在 Electron 应用中生效')
        return
      }
      void settings.setExcludedDirectories([...excludedDirectories, ...paths]).then(
        (saved) => {
          if (Array.isArray(saved)) {
            setExcludedDirectories(saved.filter((item): item is string => typeof item === 'string'))
            if (projectId !== undefined && projectFilter === projectId) {
              setProjectFilter(ALL_SCOPE)
            }
            setRefreshTick((value) => value + 1)
            message.success(`已排除 ${String(paths.length)} 个工作区`)
          }
        },
        () => {
          message.error('排除目录没有保存')
        },
      )
    },
    exportCurrent: exportCurrentStable,
    sharePoster,
    createGroup,
    deleteGroup,
    applySidebarLayout,
  }
}

function emptyReport(): UsageReport {
  return {
    projectsInScope: [],
    unassigned: [],
    totals: unknownUsage,
    unassignedUsage: unknownUsage,
    unassignedEventCount: 0,
    unassignedWorkspaceCount: 0,
    toolDistribution: [],
    tools: [],
    models: [],
    projectReferences: [],
    groupReferences: [],
    sidebarLayout: [],
    omittedWorkspaces: [],
    allToday: { state: 'unknown' },
    dailyTrend: emptyDailyTrend(),
    dailyLedger: [],
    timeZone: 'Asia/Shanghai',
  }
}

function emptyDailyTrend(): UsageReport['dailyTrend'] {
  return {
    startDay: '',
    endDay: '',
    rangeStartDay: '',
    rangeEndDay: '',
    points: [],
  }
}

function toSettingsGroup(group: ReportGroupReference): SettingsGroup {
  return {
    groupId: group.groupId,
    name: group.name,
    builtIn: group.builtIn,
  }
}

function readGroupsApi(): {
  create: (name: string) => Promise<string>
  delete: (groupId: string) => Promise<void>
  applyLayout: (patch: ProjectGroupLayoutPatch) => Promise<void>
} | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('groups' in candidate)) {
    return null
  }
  const groups = (candidate as { groups?: unknown }).groups
  if (typeof groups !== 'object' || groups === null) {
    return null
  }
  const create = (groups as { create?: unknown }).create
  const del = (groups as { delete?: unknown }).delete
  const applyLayout = (groups as { applyLayout?: unknown }).applyLayout
  if (typeof create !== 'function' || typeof del !== 'function' || typeof applyLayout !== 'function') {
    return null
  }
  return {
    create: (name: string) => create(name) as Promise<string>,
    delete: (groupId: string) => del(groupId) as Promise<void>,
    applyLayout: (patch: ProjectGroupLayoutPatch) => applyLayout(patch) as Promise<void>,
  }
}

function shiftSelection(current: DateSelection, zone: string, now: Date): DateSelection {
  const next = retainReportContext(
    {
      key: current.key,
      projectFilter: '',
      expandedKeys: [],
      startDay: current.start.format('YYYY-MM-DD'),
      endDay: current.end.format('YYYY-MM-DD'),
    },
    { now, timeZone: zone },
  )
  if (next.startDay === current.start.format('YYYY-MM-DD') && next.endDay === current.end.format('YYYY-MM-DD')) {
    return current
  }
  const start = dayjs(next.startDay)
  const end = dayjs(next.endDay)
  return { ...describeLiveRange(start, end, dayjs(next.today)), start, end }
}

function toAssignment(item: UnassignedItem): AssignmentRecord {
  return {
    id: item.id,
    name: item.toolName,
    tool: item.toolName,
    model: item.model ?? '未标明模型',
    workspace: item.workspaceName,
    workspacePath: item.workspacePath,
    sessionLabel: item.sessionLabel,
    statDay: item.statDay,
    occurredAt: item.occurredAt,
    hidden: item.hidden,
    input: metricNumber(item.usage.input),
    output: metricNumber(item.usage.output),
    cache: metricNumber(item.usage.cache),
    durationMs: metricNumber(item.usage.duration),
    durationUnsupported: item.usage.duration.state === 'unsupported',
    total: metricNumber(item.usage.total),
    assignedTo: null,
  }
}

function metricNumber(metric: ReportMetric): number | null {
  return metric.state === 'known' ? metric.value : null
}

function readUnassigned(): ((request: UnassignedListRequest) => Promise<readonly UnassignedItem[]>) | null {
  const report = readReportObject()
  if (report === null || !('unassigned' in report)) {
    return null
  }
  const load = (report as { unassigned?: unknown }).unassigned
  if (typeof load !== 'function') {
    return null
  }
  return (request: UnassignedListRequest) => load(request) as Promise<readonly UnassignedItem[]>
}

function readSuppressUnassigned(): ((request: SuppressUnassignedRequest) => Promise<void>) | null {
  const report = readReportObject()
  if (report === null || !('suppress' in report)) {
    return null
  }
  const suppress = (report as { suppress?: unknown }).suppress
  if (typeof suppress !== 'function') {
    return null
  }
  return (request: SuppressUnassignedRequest) => suppress(request) as Promise<void>
}

function readDismissedWave(): string | null {
  try {
    return localStorage.getItem(backfillDismissStorageKey)
  } catch {
    return null
  }
}

function writeDismissedWave(waveId: string | null): void {
  try {
    if (waveId === null) {
      localStorage.removeItem(backfillDismissStorageKey)
      return
    }
    localStorage.setItem(backfillDismissStorageKey, waveId)
  } catch {
    // 浏览器禁用本地存储时，收起只在当前这一次渲染里生效。
  }
}

function readScanEvents(): {
  onStatus: (listener: (status: LedgerStatus) => void) => () => void
  onUpdated: (listener: () => void) => () => void
  readStatus?: () => Promise<unknown>
  readSources?: () => Promise<unknown>
  refreshNow?: () => Promise<void>
} | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('scan' in candidate)) {
    return null
  }
  const scan = (candidate as { scan?: unknown }).scan
  if (typeof scan !== 'object' || scan === null) {
    return null
  }
  const onStatus = (scan as { onStatus?: unknown }).onStatus
  const onUpdated = (scan as { onUpdated?: unknown }).onUpdated
  const readSources = (scan as { readSources?: unknown }).readSources
  const readStatus = (scan as { readStatus?: unknown }).readStatus
  const refreshNow = (scan as { refreshNow?: unknown }).refreshNow
  if (typeof onStatus !== 'function' || typeof onUpdated !== 'function') {
    return null
  }
  return {
    onStatus: (listener) => onStatus(listener) as () => void,
    onUpdated: (listener) => onUpdated(listener) as () => void,
    ...(typeof readStatus === 'function' ? { readStatus: () => readStatus() as Promise<unknown> } : {}),
    ...(typeof readSources === 'function' ? { readSources: () => readSources() as Promise<unknown> } : {}),
    ...(typeof refreshNow === 'function' ? { refreshNow: () => refreshNow() as Promise<void> } : {}),
  }
}

function readAssignment(): ((request: AssignmentRequest) => Promise<void>) | null {
  const report = readReportObject()
  if (report === null || !('assign' in report)) {
    return null
  }
  const assign = (report as { assign?: unknown }).assign
  if (typeof assign !== 'function') {
    return null
  }
  return (request: AssignmentRequest) => assign(request) as Promise<void>
}

function readReportExport(): ((request: ReportQuery) => Promise<ExportResult | null>) | null {
  const report = readReportObject()
  if (report === null || !('export' in report)) {
    return null
  }
  const exporter = (report as { export?: unknown }).export
  if (typeof exporter !== 'function') {
    return null
  }
  return (request: ReportQuery) => exporter(request) as Promise<ExportResult | null>
}

function readReportQuery(): ((request: ReportQuery) => Promise<UsageReport>) | null {
  const report = readReportObject()
  if (report === null || !('query' in report)) {
    return null
  }
  const query = (report as { query?: unknown }).query
  if (typeof query !== 'function') {
    return null
  }
  return (request: ReportQuery) => query(request) as Promise<UsageReport>
}

function readReportObject(): object | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('report' in candidate)) {
    return null
  }
  const report = (candidate as { report?: unknown }).report
  if (typeof report !== 'object' || report === null) {
    return null
  }
  return report
}

function readWindowActive(): Promise<boolean | null> {
  const controls = readWindowControls()
  if (controls === null) {
    return Promise.resolve(null)
  }
  const active = controls.isActive ?? controls.isShown
  if (typeof active !== 'function') {
    return Promise.resolve(null)
  }
  return active().then(
    (value: unknown) => (typeof value === 'boolean' ? value : null),
    () => null,
  )
}

function readPersistedWindowState(): Promise<{
  projectFilter: string
  startDay: string
  endDay: string
  expandedKeys: readonly string[]
} | null> {
  const controls = readWindowControls()
  if (controls === null || typeof controls.readState !== 'function') {
    return Promise.resolve(null)
  }
  return controls.readState().then(
    (value: unknown) => {
      if (typeof value !== 'object' || value === null) {
        return null
      }
      const record = value as Record<string, unknown>
      if (
        typeof record.projectFilter !== 'string' ||
        typeof record.startDay !== 'string' ||
        typeof record.endDay !== 'string' ||
        !Array.isArray(record.expandedKeys)
      ) {
        return null
      }
      return {
        projectFilter: record.projectFilter,
        startDay: record.startDay,
        endDay: record.endDay,
        expandedKeys: record.expandedKeys.filter((item): item is string => typeof item === 'string'),
      }
    },
    () => null,
  )
}

function persistWindowState(state: {
  projectFilter: string
  startDay: string
  endDay: string
  expandedKeys: readonly string[]
}): Promise<void> {
  const controls = readWindowControls()
  if (controls === null || typeof controls.saveState !== 'function') {
    return Promise.resolve()
  }
  return controls.saveState(state).then(() => undefined, () => undefined)
}

function readWindowControls(): {
  isActive?: () => Promise<unknown>
  isShown?: () => Promise<unknown>
  readState?: () => Promise<unknown>
  saveState?: (state: {
    projectFilter: string
    startDay: string
    endDay: string
    expandedKeys: readonly string[]
  }) => Promise<unknown>
} | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('window' in candidate)) {
    return null
  }
  const controls = (candidate as { window?: unknown }).window
  if (typeof controls !== 'object' || controls === null) {
    return null
  }
  return controls as {
    isActive?: () => Promise<unknown>
    isShown?: () => Promise<unknown>
    readState?: () => Promise<unknown>
    saveState?: (state: {
      projectFilter: string
      startDay: string
      endDay: string
      expandedKeys: readonly string[]
    }) => Promise<unknown>
  }
}

async function loadSessionsForToolKey(
  key: string,
  query: ReportQuery,
  cache: ReadonlyMap<string, readonly ReportSessionNode[]>,
  setCache: (value: ReadonlyMap<string, readonly ReportSessionNode[]>) => void,
): Promise<void> {
  if (cache.has(key)) {
    return
  }
  const parsed = parseToolExpandKey(key)
  if (parsed === null) {
    return
  }
  const load = readSessionQuery()
  if (load === null) {
    return
  }
  const sessions = await load({
    query,
    projectId: parsed.projectId,
    directoryKey: parsed.directoryKey,
    toolId: parsed.toolId,
  })
  setCache(new Map(cache).set(key, sessions))
}

function parseToolExpandKey(key: string): { projectId: string; directoryKey: string; toolId: string } | null {
  if (!key.startsWith('tool:')) {
    return null
  }
  const parts = key.split(':')
  if (parts.length < 4) {
    return null
  }
  const toolId = parts[parts.length - 1]
  const directoryKey = parts[parts.length - 2]
  const projectId = parts.slice(1, parts.length - 2).join(':')
  if (projectId.length === 0 || toolId === undefined || toolId.length === 0 || directoryKey === undefined) {
    return null
  }
  return { projectId, directoryKey, toolId }
}

function mergeLoadedSessions(
  report: UsageReport,
  cache: ReadonlyMap<string, readonly ReportSessionNode[]>,
): UsageReport {
  if (cache.size === 0) {
    return report
  }
  return {
    ...report,
    projectsInScope: report.projectsInScope.map((project) => ({
      ...project,
      workspaces: project.workspaces.map((workspace) => ({
        ...workspace,
        tools: workspace.tools.map((tool) => {
          const key = `tool:${project.projectId}:${workspace.directoryKey}:${tool.toolId}`
          const sessions = cache.get(key)
          return sessions === undefined ? tool : { ...tool, sessions }
        }),
      })),
    })),
  }
}

function readSessionQuery(): ((request: import('@shared/contracts/usage-report').SessionListRequest) => Promise<readonly ReportSessionNode[]>) | null {
  const report = readReportObject()
  if (report === null || !('sessions' in report)) {
    return null
  }
  const load = (report as { sessions?: unknown }).sessions
  if (typeof load !== 'function') {
    return null
  }
  return (request) => load(request) as Promise<readonly ReportSessionNode[]>
}

function readSettings(): {
  readStartup: () => Promise<boolean>
  setStartup: (enabled: boolean) => Promise<boolean>
  readScanMode?: () => Promise<ScanMode>
  setScanMode?: (mode: ScanMode) => Promise<ScanMode>
  readExcludedDirectories?: () => Promise<readonly string[]>
  setExcludedDirectories?: (directories: readonly string[]) => Promise<readonly string[]>
  chooseExcludedDirectories?: () => Promise<readonly string[]>
} | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('settings' in candidate)) {
    return null
  }
  const settings = (candidate as { settings?: unknown }).settings
  if (typeof settings !== 'object' || settings === null) {
    return null
  }
  const readStartup = (settings as { readStartup?: unknown }).readStartup
  const setStartup = (settings as { setStartup?: unknown }).setStartup
  const readScanMode = (settings as { readScanMode?: unknown }).readScanMode
  const setScanMode = (settings as { setScanMode?: unknown }).setScanMode
  const readExcludedDirectories = (settings as { readExcludedDirectories?: unknown }).readExcludedDirectories
  const setExcludedDirectories = (settings as { setExcludedDirectories?: unknown }).setExcludedDirectories
  const chooseExcludedDirectories = (settings as { chooseExcludedDirectories?: unknown }).chooseExcludedDirectories
  if (typeof readStartup !== 'function' || typeof setStartup !== 'function') {
    return null
  }
  return {
    readStartup: () => readStartup() as Promise<boolean>,
    setStartup: (enabled: boolean) => setStartup(enabled) as Promise<boolean>,
    ...(typeof readScanMode === 'function' ? { readScanMode: () => readScanMode() as Promise<ScanMode> } : {}),
    ...(typeof setScanMode === 'function' ? { setScanMode: (mode: ScanMode) => setScanMode(mode) as Promise<ScanMode> } : {}),
    ...(typeof readExcludedDirectories === 'function'
      ? { readExcludedDirectories: () => readExcludedDirectories() as Promise<readonly string[]> }
      : {}),
    ...(typeof setExcludedDirectories === 'function'
      ? {
          setExcludedDirectories: (directories: readonly string[]) => setExcludedDirectories(directories) as Promise<readonly string[]>,
        }
      : {}),
    ...(typeof chooseExcludedDirectories === 'function'
      ? { chooseExcludedDirectories: () => chooseExcludedDirectories() as Promise<readonly string[]> }
      : {}),
  }
}

function readScan(): { readSources?: () => Promise<unknown> } | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('scan' in candidate)) {
    return null
  }
  const scan = (candidate as { scan?: unknown }).scan
  if (typeof scan !== 'object' || scan === null) {
    return null
  }
  const readSources = (scan as { readSources?: unknown }).readSources
  if (typeof readSources !== 'function') {
    return null
  }
  return {
    readSources: () => readSources() as Promise<unknown>,
  }
}
