import { App } from 'antd'
import { useMemo, useState } from 'react'
import type { Dayjs } from 'dayjs'
import { buildLedger, projectTodayTotal } from './build-ledger'
import { describeRange, initialDateSelection, rangeIncludesSample, type DateSelection } from './date-range'
import { optionLabel } from './format'
import { cloneSampleAssignments, cloneSampleProjects, modelOptions, toolOptions } from './sample-data'
import type { AssignmentRecord, LedgerView, ProjectRow } from './types'

const defaultExpanded = ['project:aoy', 'project:lingo', 'project:edge']

export type LedgerPrototype = {
  projects: readonly ProjectRow[]
  projectFilter: string
  toolFilter: string
  modelFilter: string
  dateLabel: string
  dateStart: Dayjs
  dateEnd: Dayjs
  scopeLabel: string
  ledger: LedgerView
  expandedKeys: readonly string[]
  pending: readonly AssignmentRecord[]
  pendingTotal: number
  assignmentOpen: boolean
  settingsOpen: boolean
  startupEnabled: boolean
  selectedAssignmentIds: ReadonlySet<string>
  assignmentTarget: string | null
  rememberWorkspace: boolean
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
  explainExport: () => void
  todayTotal: (projectId: string) => number | null
}

export function useLedgerPrototype(): LedgerPrototype {
  const { message, modal } = App.useApp()
  const [projects, setProjects] = useState(cloneSampleProjects)
  const [records, setRecords] = useState(cloneSampleAssignments)
  const [projectFilter, setProjectFilter] = useState('all')
  const [toolFilter, setToolFilter] = useState('all')
  const [modelFilter, setModelFilter] = useState('all')
  const [dateSelection, setDateSelection] = useState<DateSelection>(initialDateSelection)
  const [expandedKeys, setExpandedKeys] = useState<string[]>(defaultExpanded)
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [startupEnabled, setStartupEnabled] = useState(false)
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<ReadonlySet<string>>(new Set())
  const [assignmentTarget, setAssignmentTarget] = useState<string | null>(null)
  const [rememberWorkspace, setRememberWorkspace] = useState(false)

  const hasSample = rangeIncludesSample(dateSelection.start, dateSelection.end)
  const ledger = useMemo(
    () => buildLedger({ projects, projectFilter, toolFilter, modelFilter, hasSample }),
    [hasSample, modelFilter, projectFilter, projects, toolFilter],
  )
  const pending = records.filter((record) => record.assignedTo === null)
  const pendingTotal = pending.reduce((sum, record) => sum + (record.input ?? 0) + (record.output ?? 0), 0)
  const projectName = projectFilter === 'all' ? '全部项目' : (projects.find((project) => project.id === projectFilter)?.name ?? '全部项目')
  const dateText =
    dateSelection.key !== 'today' && hasSample ? `${dateSelection.label} · 仅含12月3日演示数据` : dateSelection.label
  const scopeLabel = [dateText, projectName, optionLabel(toolOptions, toolFilter), optionLabel(modelOptions, modelFilter)].join(' · ')

  function setDateRange(start: Dayjs, end: Dayjs): void {
    const described = describeRange(start, end)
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
    const target = projects.find((project) => project.id === assignmentTarget)
    if (target === undefined) {
      return
    }
    const rememberText = rememberWorkspace ? '已勾选记住同一工作区的后续记录。' : '不记住后续映射。'
    modal.confirm({
      title: '确认项目归属',
      content: `将 ${chosen.length} 条演示记录归属到“${target.name}”。工具、模型、时间和 Token 数保持不变。${rememberText}`,
      okText: '确认归属',
      cancelText: '取消',
      onOk: () => {
        moveAssignments(chosen, target.id)
      },
    })
  }

  function moveAssignments(chosen: readonly AssignmentRecord[], targetId: string): void {
    setProjects((current) => moveProjectUsage(current, chosen, targetId))
    setRecords((current) =>
      current.map((record) => (chosen.some((item) => item.id === record.id) ? { ...record, assignedTo: targetId } : record)),
    )
    setSelectedAssignmentIds(new Set())
    const remaining = pending.length - chosen.length
    if (remaining <= 0) {
      setAssignmentOpen(false)
    }
    message.success('归属已更新，整体总量不变')
  }

  function toggleStartup(): void {
    setStartupEnabled((current) => {
      const next = !current
      message.info(next ? '演示：已开启开机启动' : '演示：已关闭开机启动')
      return next
    })
  }

  return {
    projects,
    projectFilter,
    toolFilter,
    modelFilter,
    dateLabel: dateSelection.label,
    dateStart: dateSelection.start,
    dateEnd: dateSelection.end,
    scopeLabel,
    ledger,
    expandedKeys,
    pending,
    pendingTotal,
    assignmentOpen,
    settingsOpen,
    startupEnabled,
    selectedAssignmentIds,
    assignmentTarget,
    rememberWorkspace,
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
    explainExport: () => {
      modal.info({
        title: '导出当前范围',
        content: `报表范围：${scopeLabel}。正式应用会从一致快照生成 Excel“汇总”和“明细”两张表；原型不创建文件。`,
        okText: '知道了',
      })
    },
    todayTotal: (projectId: string) => projectTodayTotal(projects, projectId),
  }
}

function moveProjectUsage(projects: ProjectRow[], chosen: readonly AssignmentRecord[], targetId: string): ProjectRow[] {
  const next = structuredClone(projects)
  const source = next.find((project) => project.id === 'unassigned')
  const target = next.find((project) => project.id === targetId)
  const sourceTool = source?.tools[0]
  if (source === undefined || target === undefined || sourceTool === undefined) {
    return projects
  }
  for (const record of chosen) {
    sourceTool.input -= record.input ?? 0
    sourceTool.output -= record.output ?? 0
    sourceTool.cache -= record.cache ?? 0
    const existing = target.tools.find((tool) => tool.name === record.tool && tool.model === record.model)
    const destination = existing ?? { name: record.tool, model: record.model, input: 0, output: 0, cache: 0 }
    if (existing === undefined) {
      target.tools.push(destination)
    }
    destination.input += record.input ?? 0
    destination.output += record.output ?? 0
    destination.cache += record.cache ?? 0
  }
  if (sourceTool.input <= 0 && sourceTool.output <= 0 && sourceTool.cache <= 0) {
    source.tools = []
  }
  const prefix = target.sub.split(' · ')[0] ?? target.name
  target.sub = `${prefix} · ${target.tools.length} 款工具`
  return next
}
