import type { OmittedWorkspace, ReportMetric, ReportUsage, UsageReport } from '@shared/contracts/usage-report'
import {
  buildDailyLedgerTree,
  buildLedgerTree,
  dailyLedgerTreeFirstColumnTitle,
  type LedgerScope,
  type LedgerTreeKind,
  type LedgerTreeNode,
} from '@shared/ledger-tree'
import type { LedgerRecord, LedgerView, UsageTotals } from './types'
import { normalizeToolIconKey } from './tool-icon'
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

const dailyPadding = {
  all: { group: 20, project: 44, day: 68, tool: 92, model: 116 },
  group: { project: 20, day: 44, tool: 68, model: 92 },
  project: { day: 20, tool: 44, model: 68 },
} as const

type DailyPaddingMode = keyof typeof dailyPadding


export function presentReport(report: UsageReport, filterId: string): LedgerView {
  const scope = parseScopeFilter(filterId)
  const records = treeToRecords(buildLedgerTree(report, toLedgerScope(scope)), paddingMode(scope))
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


export function presentDailyLedger(report: UsageReport, filterId: string): LedgerView {
  const scope = parseScopeFilter(filterId)
  const mode = dailyPaddingMode(scope)
  const records = treeToDailyRecords(buildDailyLedgerTree(report, toLedgerScope(scope)), mode)
  const totals = totalsForScope(report, scope)
  const pendingInScope = scope.kind === 'all' && report.unassignedWorkspaceCount > 0
  const hasRows = records.length > 0
  const hasAmount = hasAny(totals)

  return {
    records,
    totals: hasAmount ? totals : null,
    pendingInScope,
    ledgerTitle: '按日汇总',
    firstColumnTitle: dailyLedgerTreeFirstColumnTitle(toLedgerScope(scope)),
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

function treeToRecords(nodes: readonly LedgerTreeNode[], mode: PaddingMode): LedgerRecord[] {
  return nodes.map((node) => treeToRecord(node, mode))
}

function treeToRecord(node: LedgerTreeNode, mode: PaddingMode): LedgerRecord {
  const children = node.children?.map((child) => treeToRecord(child, mode))
  const ownTotals = toTotals(node.usage)
  const totals =
    node.kind === 'group' && children !== undefined
      ? (() => {
          const merged = mergeUsage(children.map((child) => child.totals))
          return hasAny(merged) ? merged : null
        })()
      : ownTotals
  return {
    key: node.key,
    kind: node.kind,
    name: node.name,
    detail: node.detail,
    detailPlacement: node.detailPlacement,
    toolIcon: node.kind === 'tool' ? normalizeToolIconKey(node.iconKey) : null,
    paddingLeft: paddingFor(node.kind, mode),
    totals,
    ...(children !== undefined ? { children } : {}),
  }
}


function treeToDailyRecords(nodes: readonly LedgerTreeNode[], mode: DailyPaddingMode): LedgerRecord[] {
  return nodes.map((node) => treeToDailyRecord(node, mode))
}

function treeToDailyRecord(node: LedgerTreeNode, mode: DailyPaddingMode): LedgerRecord {
  const children = node.children?.map((child) => treeToDailyRecord(child, mode))
  const ownTotals = toTotals(node.usage)
  const totals =
    (node.kind === 'group' || node.kind === 'project') && children !== undefined
      ? (() => {
          const merged = mergeUsage(children.map((child) => child.totals))
          return hasAny(merged) ? merged : null
        })()
      : ownTotals
  return {
    key: node.key,
    kind: node.kind,
    name: node.name,
    detail: node.detail,
    detailPlacement: node.detailPlacement,
    toolIcon: node.kind === 'tool' ? normalizeToolIconKey(node.iconKey) : null,
    paddingLeft: dailyPaddingFor(node.kind, mode),
    totals,
    ...(children !== undefined ? { children } : {}),
  }
}

function dailyPaddingMode(scope: ScopeFilter): DailyPaddingMode {
  if (scope.kind === 'all') {
    return 'all'
  }
  if (scope.kind === 'group') {
    return 'group'
  }
  return 'project'
}

function dailyPaddingFor(kind: LedgerTreeKind, mode: DailyPaddingMode): number {
  if (mode === 'all') {
    return dailyPadding.all[kind as keyof (typeof dailyPadding)['all']]
  }
  if (mode === 'group') {
    if (kind === 'group') {
      return dailyPadding.all.group
    }
    return dailyPadding.group[kind as keyof (typeof dailyPadding)['group']]
  }
  return dailyPadding.project[kind as keyof (typeof dailyPadding)['project']]
}

function toLedgerScope(scope: ScopeFilter): LedgerScope {
  if (scope.kind === 'all') {
    return { kind: 'all' }
  }
  if (scope.kind === 'group') {
    return { kind: 'group', groupId: scope.groupId }
  }
  return { kind: 'project', projectId: scope.projectId }
}

function paddingMode(scope: ScopeFilter): PaddingMode {
  if (scope.kind === 'all') {
    return 'all'
  }
  if (scope.kind === 'group') {
    return 'group'
  }
  return 'project'
}

function paddingFor(kind: LedgerTreeKind, mode: PaddingMode): number {
  if (kind === 'day') {
    return 0
  }
  if (mode === 'all') {
    return padding.all[kind as keyof (typeof padding)['all']]
  }
  if (mode === 'group') {
    if (kind === 'group') {
      return padding.all.group
    }
    return padding.group[kind as keyof (typeof padding)['group']] ?? 0
  }
  if (kind === 'group' || kind === 'project') {
    return kind === 'group' ? padding.all.group : padding.all.project
  }
  return padding.project[kind as keyof (typeof padding)['project']] ?? 0
}

function totalsForScope(report: UsageReport, scope: ScopeFilter): UsageTotals {
  if (scope.kind === 'project') {
    const selected = report.projectsInScope.find((project) => project.projectId === scope.projectId)
    return toTotals(selected?.usage ?? unknownUsage)
  }
  if (scope.kind === 'group') {
    return mergeUsage(
      treeToRecords(buildLedgerTree(report, { kind: 'group', groupId: scope.groupId }), 'group').map((record) => record.totals),
    )
  }
  return toTotals(report.totals)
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