import type {
  ReportMetric,
  ReportProjectNode,
  ReportToolNode,
  ReportUsage,
  UsageReport,
} from '@shared/contracts/usage-report'
import type { LedgerRecord, LedgerView, ToolIconName, UsageTotals } from './types'

export function presentReport(report: UsageReport, projectId: string | null): LedgerView {
  const scopeAll = projectId === null
  const records = scopeAll
    ? report.projectsInScope.map((project) => projectRecord(project))
    : report.projectsInScope.flatMap((project) => project.tools.map((tool) => toolRecord(project.projectId, tool, false)))
  const totals = toTotals(report.totals)
  const pendingInScope = scopeAll && report.unassignedEventCount > 0
  const hasRows = records.length > 0
  const hasAmount = hasAny(totals)

  return {
    records,
    totals: hasAmount ? totals : null,
    pendingInScope,
    ledgerTitle: scopeAll ? '项目账本' : '工作区账本',
    firstColumnTitle: scopeAll ? '项目 / 工具 / 模型' : '工具 / 模型',
    totalLabel: totalLabel(scopeAll, pendingInScope),
    reportMessage: reportMessage(hasRows, pendingInScope),
    emptyMessage: emptyMessage(hasRows, pendingInScope),
  }
}

function projectRecord(project: ReportProjectNode): LedgerRecord {
  return {
    key: `project:${project.projectId}`,
    kind: 'project',
    name: project.projectName,
    detail: directoryDetail(project),
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: 20,
    totals: toTotals(project.usage),
    children: project.tools.map((tool) => toolRecord(project.projectId, tool, true)),
  }
}

function directoryDetail(project: ReportProjectNode): string {
  const labels = (project.directories ?? []).map((directory) => directory.label)
  if (labels.length === 0) {
    return '项目汇总 · 展开查看工具'
  }
  return labels.join(' · ')
}

function toolRecord(projectId: string, tool: ReportToolNode, scopeAll: boolean): LedgerRecord {
  return {
    key: `tool:${projectId}:${tool.toolId}`,
    kind: 'tool',
    name: tool.toolName,
    detail: `${tool.models.length} 个模型`,
    detailPlacement: 'inline',
    toolIcon: iconName(tool.iconKey),
    paddingLeft: scopeAll ? 48 : 20,
    totals: toTotals(tool.usage),
    children: tool.models.map((model) => ({
      key: `model:${projectId}:${tool.toolId}:${model.model ?? ''}`,
      kind: 'model' as const,
      name: model.model ?? '未标明模型',
      detail: null,
      detailPlacement: 'block' as const,
      toolIcon: null,
      paddingLeft: scopeAll ? 76 : 48,
      totals: toTotals(model.usage),
    })),
  }
}

function toTotals(usage: ReportUsage): UsageTotals {
  return {
    input: metricNumber(usage.input),
    output: metricNumber(usage.output),
    cache: metricNumber(usage.cache),
    total: metricNumber(usage.total),
  }
}

function metricNumber(metric: ReportMetric): number | null {
  return metric.state === 'known' ? metric.value : null
}

function hasAny(totals: UsageTotals): boolean {
  return totals.input !== null || totals.output !== null || totals.cache !== null || totals.total !== null
}

function iconName(iconKey: string | null): ToolIconName | null {
  if (iconKey === 'codex' || iconKey === 'claude') {
    return iconKey
  }
  return null
}

function totalLabel(scopeAll: boolean, pendingInScope: boolean): string {
  if (!scopeAll) {
    return '当前项目总计'
  }
  return pendingInScope ? '当前范围总计（含待归属）' : '当前范围总计'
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

function emptyMessage(hasRows: boolean, pendingInScope: boolean): string | null {
  if (hasRows) {
    return null
  }
  if (pendingInScope) {
    return '当前范围没有已归属的项目记录。'
  }
  return '当前范围尚无已采集的工作区记录。'
}
