import { App } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import dayjs, { type Dayjs } from 'dayjs'
import type { AssignmentRequest, ExportResult, SuppressUnassignedRequest } from '@shared/contracts/desktop-api'
import { calendarDay } from '@shared/calendar-day'
import type { ScanActivity } from '@shared/contracts/scan-activity'
import { isScanMode, scanIntervalMs, type ScanMode } from '@shared/contracts/scan-interval'
import type {
  ReportMetric,
  ReportQuery,
  ReportUsage,
  UnassignedItem,
  UnassignedListRequest,
  UsageReport,
} from '@shared/contracts/usage-report'
import { describeLiveRange, type DateSelection } from './date-range'
import { retainReportContext } from './report-context'
import { describeReportHeader, type WorkspacePathItem } from './report-header'
import { presentReport } from './present-report'
import { shouldRefreshLedger } from './refresh-visibility'
import type { AssignmentRecord, LedgerView, ToolIconName } from './types'

const unknownUsage: ReportUsage = {
  input: { state: 'unknown' },
  output: { state: 'unknown' },
  cache: { state: 'unknown' },
  total: { state: 'unknown' },
}

export type LedgerReport = {
  sidebarProjects: readonly { id: string; name: string; today: number | null }[]
  projectFilter: string
  toolFilter: string
  modelFilter: string
  toolOptions: readonly { value: string; label: string }[]
  modelOptions: readonly { value: string; label: string }[]
  toolIcon: ToolIconName | null
  dateLabel: string
  dateStart: Dayjs
  dateEnd: Dayjs
  today: Dayjs
  pageTitle: string
  pageSubtitle: string
  pageWorkspacePaths: readonly WorkspacePathItem[]
  ledger: LedgerView
  expandedKeys: readonly string[]
  pending: readonly AssignmentRecord[]
  pendingCount: number
  pendingTotal: number | null
  assignmentProjects: readonly { value: string; label: string }[]
  assignmentOpen: boolean
  settingsOpen: boolean
  startupEnabled: boolean
  scanMode: ScanMode
  timeZone: string
  excludedDirectories: readonly string[]
  selectedAssignmentIds: ReadonlySet<string>
  assignmentTarget: string | null
  rememberWorkspace: boolean
  assignmentShowHidden: boolean
  statusDetail: string
  scanActivity: ScanActivity
  setProjectFilter: (projectId: string) => void
  setToolFilter: (tool: string) => void
  setModelFilter: (model: string) => void
  setDateRange: (start: Dayjs, end: Dayjs) => void
  toggleExpanded: (key: string) => void
  openAssignment: () => void
  closeAssignment: () => void
  toggleAssignment: (id: string) => void
  setAssignmentTarget: (projectId: string | null) => void
  setRememberWorkspace: (remember: boolean) => void
  setAssignmentShowHidden: (show: boolean) => void
  hideSelectedAssignments: () => void
  confirmAssignment: () => void
  openSettings: () => void
  closeSettings: () => void
  toggleStartup: () => void
  chooseScanMode: (mode: ScanMode) => void
  addExcludedDirectories: () => void
  removeExcludedDirectory: (directory: string) => void
  exportCurrent: () => void
}

export function useLedgerReport(): LedgerReport {
  const { message } = App.useApp()
  const [now, setNow] = useState(() => new Date())
  const [timeZone, setTimeZone] = useState('Asia/Shanghai')
  const today = useMemo(() => dayjs(calendarDay(now.toISOString(), timeZone)), [now, timeZone])
  const [report, setReport] = useState<UsageReport>(emptyReport)
  const [statusDetail, setStatusDetail] = useState('正在读取本地账本')
  const [projectFilter, setProjectFilter] = useState('all')
  const [toolFilter, setToolFilter] = useState('all')
  const [modelFilter, setModelFilter] = useState('all')
  const [dateSelection, setDateSelection] = useState<DateSelection>(() => {
    const initial = dayjs(calendarDay(new Date().toISOString(), 'Asia/Shanghai'))
    return {
      ...describeLiveRange(initial, initial, initial),
      start: initial.startOf('day'),
      end: initial.startOf('day'),
    }
  })
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [startupEnabled, setStartupEnabled] = useState(false)
  const [scanMode, setScanMode] = useState<ScanMode>('standard')
  const [excludedDirectories, setExcludedDirectories] = useState<readonly string[]>([])
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<ReadonlySet<string>>(new Set())
  const [assignmentTarget, setAssignmentTarget] = useState<string | null>(null)
  const [rememberWorkspace, setRememberWorkspace] = useState(false)
  const [assignmentShowHidden, setAssignmentShowHidden] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [refreshPaused, setRefreshPaused] = useState(false)
  const [scanActivity, setScanActivity] = useState<ScanActivity>('idle')
  const [assignmentItems, setAssignmentItems] = useState<readonly AssignmentRecord[]>([])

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
      if (shouldRefreshLedger(document.visibilityState)) {
        if (!cancelled) {
          setRefreshPaused(false)
        }
        return
      }
      const shown = await readWindowShown()
      if (!cancelled) {
        setRefreshPaused(shown === false)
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
    if (refreshPaused) {
      return
    }
    const timer = window.setInterval(() => {
      setNow(new Date())
      setRefreshTick((value) => value + 1)
    }, scanIntervalMs(scanMode))
    setRefreshTick((value) => value + 1)
    return () => {
      window.clearInterval(timer)
    }
  }, [refreshPaused, scanMode])

  const view = retainReportContext(
    {
      key: dateSelection.key,
      projectFilter,
      toolFilter,
      modelFilter,
      expandedKeys,
      startDay: dateSelection.start.format('YYYY-MM-DD'),
      endDay: dateSelection.end.format('YYYY-MM-DD'),
    },
    { now, timeZone },
  )

  const request = useMemo<ReportQuery>(
    () => ({
      projectId: null,
      toolId: view.toolFilter === 'all' ? null : view.toolFilter,
      model: view.modelFilter === 'all' ? null : view.modelFilter,
      startDay: view.startDay,
      endDay: view.endDay,
      today: view.today,
      timeZone,
    }),
    [timeZone, view.endDay, view.modelFilter, view.startDay, view.today, view.toolFilter],
  )

  useEffect(() => {
    setDateSelection((current) => shiftSelection(current, timeZone, now))
  }, [now, timeZone])

  useEffect(() => {
    const query = readReportQuery()
    if (query === null) {
      setReport(emptyReport())
      setStatusDetail('未连接主进程账本')
      return
    }
    if (refreshPaused) {
      return
    }
    let cancelled = false
    setStatusDetail('正在读取本地账本')
    void query(request).then(
      (next) => {
        if (!cancelled) {
          setReport(next)
          setTimeZone(next.timeZone)
          setDateSelection((current) => shiftSelection(current, next.timeZone, now))
          setStatusDetail('已连接本地账本')
        }
      },
      () => {
        if (!cancelled) {
          setReport(emptyReport())
          setStatusDetail('账本查询没有完成')
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [now, refreshPaused, refreshTick, request])

  useEffect(() => {
    const scan = readScanEvents()
    if (scan === null) {
      return
    }
    const stopActivity = scan.onActivity((activity) => {
      setScanActivity(activity)
    })
    const stopUpdated = scan.onUpdated(() => {
      if (!refreshPaused) {
        setRefreshTick((value) => value + 1)
      }
    })
    return () => {
      stopActivity()
      stopUpdated()
    }
  }, [refreshPaused])

  const ledger = useMemo(
    () => presentReport(report, projectFilter === 'all' ? null : projectFilter),
    [projectFilter, report],
  )
  const pending = assignmentItems
  const toolOptions = withSelected(
    [{ value: 'all', label: '全部工具' }, ...report.tools.map((tool) => ({ value: tool.toolId, label: tool.displayName }))],
    toolFilter,
  )
  const modelOptions = withSelected(
    [{ value: 'all', label: '全部模型' }, ...report.models.map((model) => ({ value: model, label: model }))],
    modelFilter,
  )
  const selectedTool = report.tools.find((tool) => tool.toolId === toolFilter)
  const toolIcon: ToolIconName | null =
    selectedTool?.iconKey === 'codex' || selectedTool?.iconKey === 'claude' ? selectedTool.iconKey : null
  const pageHeader = useMemo(() => describeReportHeader(projectFilter, report), [projectFilter, report])

  function setDateRange(start: Dayjs, end: Dayjs): void {
    const described = describeLiveRange(start, end, today)
    setDateSelection({ ...described, start: start.startOf('day'), end: end.startOf('day') })
  }

  function toggleExpanded(key: string): void {
    setExpandedKeys((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))
    requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(`[data-expand-key="${CSS.escape(key)}"]`)?.focus()
    })
  }

  async function reloadAssignmentItems(includeHidden: boolean): Promise<readonly AssignmentRecord[]> {
    const load = readUnassigned()
    if (load === null) {
      return assignmentItems
    }
    const items = await load({ query: request, includeHidden })
    const mapped = items.map(toAssignment)
    setAssignmentItems(mapped)
    return mapped
  }

  async function reloadReport(): Promise<UsageReport | null> {
    const query = readReportQuery()
    if (query === null) {
      return null
    }
    const next = await query(request)
    setReport(next)
    setStatusDetail('已是最新')
    return next
  }

  function openAssignment(): void {
    if (report.unassignedEventCount === 0) {
      return
    }
    const load = readUnassigned()
    if (load === null) {
      message.info('待归属明细将在 Electron 应用中读取')
      return
    }
    setAssignmentShowHidden(false)
    void load({ query: request, includeHidden: false }).then(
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
    const chosen = pending.filter((record) => selectedAssignmentIds.has(record.id))
    if (chosen.length === 0) {
      message.warning('请先选择待归属记录')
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
    const assignment: AssignmentRequest = {
      eventIds: chosen.map((record) => record.id),
      projectId: assignmentTarget,
      remember: rememberWorkspace,
    }
    void assign(assignment).then(
      async () => {
        const next = await reloadReport()
        await reloadAssignmentItems(assignmentShowHidden)
        if (next !== null && next.unassignedEventCount === 0 && !assignmentShowHidden) {
          setAssignmentOpen(false)
        }
        setSelectedAssignmentIds(new Set())
      },
      () => {
        message.error('归属没有写入账本')
      },
    )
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

  return {
    sidebarProjects: [
      { id: 'all', name: '全部', today: metricNumber(report.allToday) },
      ...report.projectReferences.map((project) => ({
        id: project.projectId,
        name: project.name,
        today: metricNumber(project.today),
      })),
    ],
    projectFilter,
    toolFilter,
    modelFilter,
    toolOptions,
    modelOptions,
    toolIcon,
    dateLabel: dateSelection.label,
    dateStart: dateSelection.start,
    dateEnd: dateSelection.end,
    today,
    pageTitle: pageHeader.title,
    pageSubtitle: pageHeader.subtitle,
    pageWorkspacePaths: pageHeader.workspacePaths,
    ledger,
    expandedKeys,
    pending,
    pendingCount: report.unassignedEventCount,
    pendingTotal: metricNumber(report.unassignedUsage.total),
    assignmentProjects: report.projectReferences.map((project) => ({ value: project.projectId, label: project.name })),
    assignmentOpen,
    settingsOpen,
    startupEnabled,
    scanMode,
    timeZone,
    selectedAssignmentIds,
    assignmentTarget,
    rememberWorkspace,
    assignmentShowHidden,
    statusDetail,
    scanActivity,
    setProjectFilter,
    setToolFilter,
    setModelFilter,
    setDateRange,
    toggleExpanded,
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
      const chosen = pending.filter((record) => selectedAssignmentIds.has(record.id))
      if (chosen.length === 0) {
        message.warning('请先选择待归属记录')
        return
      }
      const suppress = readSuppressUnassigned()
      if (suppress === null) {
        message.info('屏蔽将在 Electron 应用中写入')
        return
      }
      const payload: SuppressUnassignedRequest = { eventIds: chosen.map((record) => record.id) }
      void suppress(payload).then(
        async () => {
          const next = await reloadReport()
          const items = await reloadAssignmentItems(assignmentShowHidden)
          setSelectedAssignmentIds(new Set())
          if (next !== null && next.unassignedEventCount === 0 && items.filter((record) => !record.hidden).length === 0) {
            setAssignmentOpen(false)
          }
        },
        () => {
          message.error('屏蔽没有写入账本')
        },
      )
    },
    confirmAssignment,
    openSettings: () => {
      setSettingsOpen(true)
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
    },
    closeSettings: () => {
      setSettingsOpen(false)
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
    exportCurrent: () => {
      const exporter = readReportExport()
      if (exporter === null) {
        message.info('导出将在 Electron 应用中生效')
        return
      }
      const exportRequest: ReportQuery = {
        ...request,
        projectId: projectFilter === 'all' ? null : projectFilter,
      }
      void exporter(exportRequest).then(
        (result) => {
          if (result !== null) {
            message.success(`已导出 ${result.fileName}`)
          }
        },
        () => {
          message.error('导出没有写入工作簿')
        },
      )
    },
  }
}

function emptyReport(): UsageReport {
  return {
    projectsInScope: [],
    unassigned: [],
    totals: unknownUsage,
    unassignedUsage: unknownUsage,
    unassignedEventCount: 0,
    tools: [],
    models: [],
    projectReferences: [],
    omittedWorkspaces: [],
    allToday: { state: 'unknown' },
    timeZone: 'Asia/Shanghai',
  }
}

function shiftSelection(current: DateSelection, zone: string, now: Date): DateSelection {
  const next = retainReportContext(
    {
      key: current.key,
      projectFilter: '',
      toolFilter: '',
      modelFilter: '',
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
    total: metricNumber(item.usage.total),
    assignedTo: null,
  }
}

function metricNumber(metric: ReportMetric): number | null {
  return metric.state === 'known' ? metric.value : null
}

function withSelected(options: { value: string; label: string }[], selected: string): { value: string; label: string }[] {
  if (selected === 'all' || options.some((option) => option.value === selected)) {
    return options
  }
  return [...options, { value: selected, label: selected }]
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

function readScanEvents(): {
  onActivity: (listener: (activity: ScanActivity) => void) => () => void
  onUpdated: (listener: () => void) => () => void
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
  const onActivity = (scan as { onActivity?: unknown }).onActivity
  const onUpdated = (scan as { onUpdated?: unknown }).onUpdated
  if (typeof onActivity !== 'function' || typeof onUpdated !== 'function') {
    return null
  }
  return {
    onActivity: (listener) => onActivity(listener) as () => void,
    onUpdated: (listener) => onUpdated(listener) as () => void,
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

function readWindowShown(): Promise<boolean | null> {
  if (!('api' in window)) {
    return Promise.resolve(null)
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('window' in candidate)) {
    return Promise.resolve(null)
  }
  const controls = (candidate as { window?: unknown }).window
  if (typeof controls !== 'object' || controls === null || !('isShown' in controls)) {
    return Promise.resolve(null)
  }
  const shown = (controls as { isShown?: unknown }).isShown
  if (typeof shown !== 'function') {
    return Promise.resolve(null)
  }
  return shown().then(
    (value: unknown) => (typeof value === 'boolean' ? value : null),
    () => null,
  )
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
