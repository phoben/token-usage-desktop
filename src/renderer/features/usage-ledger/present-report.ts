import type {
  OmittedWorkspace,
  ReportMetric,
  ReportProjectNode,
  ReportSessionNode,
  ReportToolNode,
  ReportUsage,
  ReportWorkspaceNode,
  UsageReport,
} from '@shared/contracts/usage-report'
import type { LedgerRecord, LedgerView, ToolIconName, UsageTotals } from './types'
import { parseScopeFilter, type ScopeFilter } from './scope-filter'

const unknownUsage: ReportUsage = {
  input: { state: 'unknown' },
  output: { state: 'unknown' },
  cache: { state: 'unknown' },
  total: { state: 'unknown' },
  duration: { state: 'unknown' },
}

type PaddingMode = 'all' | 'group' | 'project'

const padding = {
  all: { group: 20, project: 44, workspace: 68, tool: 92, session: 116, model: 140 },
  group: { project: 20, workspace: 44, tool: 68, session: 92, model: 116 },
  project: { workspace: 20, tool: 44, session: 68, model: 92 },
} as const

export function presentReport(report: UsageReport, filterId: string): LedgerView {
  const scope = parseScopeFilter(filterId)
  const records = recordsForScope(report, scope)
  const totals = totalsForScope(report, scope)
  const pendingInScope = scope.kind === 'all' && report.unassignedWorkspaceCount > 0
  const hasRows = records.length > 0
  const hasAmount = hasAny(totals)

  return {
    records,
    totals: hasAmount ? totals : null,
    pendingInScope,
    ledgerTitle: scope.kind === 'project' ? '工作区账本' : '项目账本',
    firstColumnTitle: firstColumnTitle(scope),
    totalLabel: totalLabel(scope, pendingInScope, report.omittedWorkspaces.length),
    exclusionNote: exclusionNote(report.omittedWorkspaces),
    reportMessage: reportMessage(hasRows, pendingInScope),
    emptyMessage: emptyMessage(hasRows, pendingInScope, scope),
  }
}

export function mergeUsage(items: readonly (UsageTotals | null)[]): UsageTotals {
  let input: number | null = null
  let output: number | null = null
  let cache: number | null = null
  let durationMs: number | null = null
  let total: number | null = null
  let durationUnsupported = false
  let sawDuration = false

  for (const item of items) {
    if (item === null) {
      continue
    }
    input = addKnown(input, item.input)
    output = addKnown(output, item.output)
    cache = addKnown(cache, item.cache)
    total = addKnown(total, item.total)
    if (item.durationUnsupported === true) {
      durationUnsupported = true
    } else if (item.durationMs !== null) {
      durationMs = addKnown(durationMs, item.durationMs)
      sawDuration = true
    }
  }

  return {
    input,
    output,
    cache,
    durationMs: sawDuration ? durationMs : null,
    durationUnsupported: durationUnsupported && !sawDuration,
    total,
  }
}

function recordsForScope(report: UsageReport, scope: ScopeFilter): LedgerRecord[] {
  if (scope.kind === 'all') {
    return allScopeRecords(report)
  }
  if (scope.kind === 'group') {
    return groupScopeRecords(report, scope.groupId)
  }
  const selected = report.projectsInScope.find((project) => project.projectId === scope.projectId)
  return (selected?.workspaces ?? []).map((workspace) => workspaceRecord(scope.projectId, workspace, 'project'))
}

function groupScopeRecords(report: UsageReport, groupId: string): LedgerRecord[] {
  const group = report.sidebarLayout.find((entry) => entry.groupId === groupId)
  const projectById = new Map(report.projectsInScope.map((project) => [project.projectId, project]))
  return (group?.projects ?? [])
    .map((entry) => projectById.get(entry.projectId))
    .filter((project): project is ReportProjectNode => project !== undefined)
    .map((project) => projectRecord(project, 'group'))
}

function totalsForScope(report: UsageReport, scope: ScopeFilter): UsageTotals {
  if (scope.kind === 'project') {
    const selected = report.projectsInScope.find((project) => project.projectId === scope.projectId)
    return toTotals(selected?.usage ?? unknownUsage)
  }
  if (scope.kind === 'group') {
    return mergeUsage(groupScopeRecords(report, scope.groupId).map((record) => record.totals))
  }
  return toTotals(report.totals)
}

function allScopeRecords(report: UsageReport): LedgerRecord[] {
  const projectById = new Map(report.projectsInScope.map((project) => [project.projectId, project]))
  return report.sidebarLayout.map((group) => {
    const children = group.projects
      .map((entry) => projectById.get(entry.projectId))
      .filter((project): project is ReportProjectNode => project !== undefined)
      .map((project) => projectRecord(project, 'all'))
    const merged = mergeUsage(children.map((child) => child.totals))
    return {
      key: `group:${group.groupId}`,
      kind: 'group',
      name: group.name,
      detail: null,
      detailPlacement: 'block',
      toolIcon: null,
      paddingLeft: padding.all.group,
      totals: hasAny(merged) ? merged : null,
      children,
    }
  })
}

function projectRecord(project: ReportProjectNode, mode: 'all' | 'group'): LedgerRecord {
  const offsets = mode === 'all' ? padding.all : padding.group
  return {
    key: `project:${project.projectId}`,
    kind: 'project',
    name: project.projectName,
    detail: null,
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: offsets.project,
    totals: toTotals(project.usage),
    children: project.workspaces.map((workspace) => workspaceRecord(project.projectId, workspace, mode)),
  }
}

function workspaceRecord(projectId: string, workspace: ReportWorkspaceNode, mode: PaddingMode): LedgerRecord {
  const offsets = padding[mode]
  return {
    key: `workspace:${projectId}:${workspace.directoryKey}`,
    kind: 'workspace',
    name: workspace.name,
    detail: null,
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: offsets.workspace,
    totals: toTotals(workspace.usage),
    children: workspace.tools.map((tool) => toolRecord(projectId, workspace.directoryKey, tool, mode)),
  }
}

function toolRecord(projectId: string, directoryKey: string, tool: ReportToolNode, mode: PaddingMode): LedgerRecord {
  const offsets = padding[mode]
  return {
    key: `tool:${projectId}:${directoryKey}:${tool.toolId}`,
    kind: 'tool',
    name: tool.toolName,
    detail: `${tool.sessions.length} 个会话`,
    detailPlacement: 'inline',
    toolIcon: iconName(tool.iconKey),
    paddingLeft: offsets.tool,
    totals: toTotals(tool.usage),
    children: tool.sessions.map((session) => sessionRecord(projectId, directoryKey, tool.toolId, session, mode)),
  }
}

function sessionRecord(
  projectId: string,
  directoryKey: string,
  toolId: string,
  session: ReportSessionNode,
  mode: PaddingMode,
): LedgerRecord {
  const offsets = padding[mode]
  return {
    key: `session:${projectId}:${directoryKey}:${toolId}:${session.sessionKey}`,
    kind: 'session',
    name: session.label,
    detail: session.label === session.timeLabel ? `${session.models.length} 个模型` : `${session.timeLabel} · ${session.models.length} 个模型`,
    detailPlacement: 'inline',
    toolIcon: null,
    paddingLeft: offsets.session,
    totals: toTotals(session.usage),
    children: session.models.map((model) => ({
      key: `model:${projectId}:${directoryKey}:${toolId}:${session.sessionKey}:${model.model ?? ''}`,
      kind: 'model' as const,
      name: model.model ?? '未标明模型',
      detail: null,
      detailPlacement: 'block' as const,
      toolIcon: null,
      paddingLeft: offsets.model,
      totals: toTotals(model.usage),
    })),
  }
}

function firstColumnTitle(scope: ScopeFilter): string {
  if (scope.kind === 'all') {
    return '分组 / 仓库 / 工作区 / 工具 / 会话 / 模型'
  }
  if (scope.kind === 'group') {
    return '仓库 / 工作区 / 工具 / 会话 / 模型'
  }
  return '工作区 / 工具 / 会话 / 模型'
}

function toTotals(usage: ReportUsage): UsageTotals {
  return {
    input: metricNumber(usage.input),
    output: metricNumber(usage.output),
    cache: metricNumber(usage.cache),
    durationMs: metricNumber(usage.duration),
    durationUnsupported: usage.duration.state === 'unsupported',
    total: metricNumber(usage.total),
  }
}

function metricNumber(metric: ReportMetric): number | null {
  return metric.state === 'known' ? metric.value : null
}

function addKnown(current: number | null, value: number | null): number | null {
  if (value === null) {
    return current
  }
  return (current ?? 0) + value
}

function hasAny(totals: UsageTotals): boolean {
  return (
    totals.input !== null ||
    totals.output !== null ||
    totals.cache !== null ||
    totals.durationMs !== null ||
    totals.durationUnsupported === true ||
    totals.total !== null
  )
}

function iconName(iconKey: string | null): ToolIconName | null {
  if (iconKey === 'codex' || iconKey === 'claude' || iconKey === 'grok' || iconKey === 'cursor') {
    return iconKey
  }
  return null
}

function totalLabel(scope: ScopeFilter, pendingInScope: boolean, omittedCount: number): string {
  if (scope.kind === 'project') {
    return omittedCount > 0 ? '当前项目总计（不含已排除工作区）' : '当前项目总计'
  }
  if (scope.kind === 'group') {
    return omittedCount > 0 ? '当前分组总计（不含已排除工作区）' : '当前分组总计'
  }
  if (pendingInScope && omittedCount > 0) {
    return '当前范围总计（含待归属，不含已排除工作区）'
  }
  if (pendingInScope) {
    return '当前范围总计（含待归属）'
  }
  return omittedCount > 0 ? '当前范围总计（不含已排除工作区）' : '当前范围总计'
}

function exclusionNote(omitted: readonly OmittedWorkspace[]): string | null {
  if (omitted.length === 0) {
    return null
  }
  const roots: string[] = []
  for (const item of omitted) {
    if (!roots.includes(item.excludedBy)) {
      roots.push(item.excludedBy)
    }
  }
  const listed = roots.length <= 3 ? roots.join('、') : `${roots.slice(0, 3).join('、')} 等 ${String(roots.length)} 个目录`
  return `合计不含 ${listed} 下的 ${String(omitted.length)} 个工作区。`
}

function reportMessage(hasRows: boolean, pendingInScope: boolean): string | null {
  if (hasRows) {
    return null
  }
  if (pendingInScope) {
    return '待归属用量已计入总计，不在项目账本中单列。'
  }
  return '所选范围尚无已采集记录；历史来源仍可能在回填。'
}

function emptyMessage(hasRows: boolean, pendingInScope: boolean, scope: ScopeFilter): string | null {
  if (hasRows) {
    return null
  }
  if (pendingInScope) {
    return '当前范围没有已归属的项目记录。'
  }
  if (scope.kind === 'project') {
    return '当前范围尚无已采集的工作区记录。'
  }
  if (scope.kind === 'group') {
    return '当前分组没有已归属的项目记录。'
  }
  return '当前范围尚无已采集的项目记录。'
}