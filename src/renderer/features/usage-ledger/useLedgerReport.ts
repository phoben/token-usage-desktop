import { App } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import dayjs, { type Dayjs } from 'dayjs'
import type { AssignmentRequest, ExportResult } from '@shared/contracts/desktop-api'
import { calendarDay } from '@shared/calendar-day'
import { refreshIntervalMs } from '@shared/contracts/refresh'
import type { ReportMetric, ReportQuery, ReportUsage, UnassignedItem, UsageReport } from '@shared/contracts/usage-report'
import { describeLiveRange, type DateSelection } from './date-range'
import { retainReportContext } from './report-context'
import { optionLabel } from './format'
import { presentReport } from './present-report'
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
  scopeLabel: string
  ledger: LedgerView
  expandedKeys: readonly string[]
  pending: readonly AssignmentRecord[]
  pendingTotal: number | null
  assignmentProjects: readonly { value: string; label: string }[]
  assignmentOpen: boolean
  settingsOpen: boolean
  startupEnabled: boolean
  timeZone: string
  selectedAssignmentIds: ReadonlySet<string>
  assignmentTarget: string | null
  rememberWorkspace: boolean
  statusDetail: string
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
  confirmAssignment: () => void
  openSettings: () => void
  closeSettings: () => void
  toggleStartup: () => void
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
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<ReadonlySet<string>>(new Set())
  const [assignmentTarget, setAssignmentTarget] = useState<string | null>(null)
  const [rememberWorkspace, setRememberWorkspace] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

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
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
      setRefreshTick((value) => value + 1)
    }, refreshIntervalMs)
    return () => {
      clearInterval(timer)
    }
  }, [])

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
      projectId: view.projectFilter === 'all' ? null : view.projectFilter,
      toolId: view.toolFilter === 'all' ? null : view.toolFilter,
      model: view.modelFilter === 'all' ? null : view.modelFilter,
      startDay: view.startDay,
      endDay: view.endDay,
      today: view.today,
      timeZone,
    }),
    [timeZone, view.endDay, view.modelFilter, view.projectFilter, view.startDay, view.today, view.toolFilter],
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
  }, [now, refreshTick, request])

  const ledger = useMemo(
    () => presentReport(report, request.projectId),
    [report, request.projectId],
  )
  const pending = report.unassigned.map(toAssignment)
  const projectName =
    projectFilter === 'all'
      ? '全部项目'
      : (report.projectReferences.find((project) => project.projectId === projectFilter)?.name ?? projectFilter)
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
  const scopeLabel = [dateSelection.label, projectName, optionLabel(toolOptions, toolFilter), optionLabel(modelOptions, modelFilter)].join(' · ')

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

  function openAssignment(): void {
    if (pending.length === 0) {
      return
    }
    setSelectedAssignmentIds(new Set())
    setAssignmentTarget(null)
    setRememberWorkspace(false)
    setAssignmentOpen(true)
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
        const query = readReportQuery()
        const next = query === null ? null : await query(request)
        if (next !== null) {
          setReport(next)
          setStatusDetail('已连接本地账本')
          if (next.unassignedEventCount === 0) {
            setAssignmentOpen(false)
          }
        }
        setSelectedAssignmentIds(new Set())
      },
      () => {
        message.error('归属没有写入账本')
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
    scopeLabel,
    ledger,
    expandedKeys,
    pending,
    pendingTotal: metricNumber(report.unassignedUsage.total),
    assignmentProjects: report.projectReferences.map((project) => ({ value: project.projectId, label: project.name })),
    assignmentOpen,
    settingsOpen,
    startupEnabled,
    timeZone,
    selectedAssignmentIds,
    assignmentTarget,
    rememberWorkspace,
    statusDetail,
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
    confirmAssignment,
    openSettings: () => {
      setSettingsOpen(true)
    },
    closeSettings: () => {
      setSettingsOpen(false)
    },
    toggleStartup,
    exportCurrent: () => {
      const exporter = readReportExport()
      if (exporter === null) {
        message.info('导出将在 Electron 应用中生效')
        return
      }
      void exporter(request).then(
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

function readSettings(): { readStartup: () => Promise<boolean>; setStartup: (enabled: boolean) => Promise<boolean> } | null {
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
  if (typeof readStartup !== 'function' || typeof setStartup !== 'function') {
    return null
  }
  return {
    readStartup: () => readStartup() as Promise<boolean>,
    setStartup: (enabled: boolean) => setStartup(enabled) as Promise<boolean>,
  }
}
