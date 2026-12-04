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

const unknownUsage: ReportUsage = {
  input: { state: 'unknown' },
  output: { state: 'unknown' },
  cache: { state: 'unknown' },
  total: { state: 'unknown' },
}

export function presentReport(report: UsageReport, projectId: string | null): LedgerView {
  const scopeAll = projectId === null
  const selected = scopeAll ? null : report.projectsInScope.find((project) => project.projectId === projectId)
  const records = scopeAll
    ? report.projectsInScope.map((project) => projectRecord(project))
    : (selected?.workspaces ?? []).map((workspace) => workspaceRecord(selected?.projectId ?? projectId ?? '', workspace, false))
  const totals = toTotals(scopeAll ? report.totals : (selected?.usage ?? unknownUsage))
  const pendingInScope = scopeAll && report.unassignedEventCount > 0
  const hasRows = records.length > 0
  const hasAmount = hasAny(totals)

  return {
    records,
    totals: hasAmount ? totals : null,
    pendingInScope,
    ledgerTitle: scopeAll ? '项目账本' : '工作区账本',
    firstColumnTitle: scopeAll ? '仓库 / 工作区 / 工具 / 会话 / 模型' : '工作区 / 工具 / 会话 / 模型',
    totalLabel: totalLabel(scopeAll, pendingInScope, report.omittedWorkspaces.length),
    exclusionNote: exclusionNote(report.omittedWorkspaces),
    reportMessage: reportMessage(hasRows, pendingInScope),
    emptyMessage: emptyMessage(hasRows, pendingInScope),
  }
}

function projectRecord(project: ReportProjectNode): LedgerRecord {
  return {
    key: `project:${project.projectId}`,
    kind: 'project',
    name: project.projectName,
    detail: null,
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: 20,
    totals: toTotals(project.usage),
    children: project.workspaces.map((workspace) => workspaceRecord(project.projectId, workspace, true)),
  }
}

function workspaceRecord(projectId: string, workspace: ReportWorkspaceNode, scopeAll: boolean): LedgerRecord {
  return {
    key: `workspace:${projectId}:${workspace.directoryKey}`,
    kind: 'workspace',
    name: workspace.name,
    detail: null,
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: scopeAll ? 44 : 20,
    totals: toTotals(workspace.usage),
    children: workspace.tools.map((tool) => toolRecord(projectId, workspace.directoryKey, tool, scopeAll)),
  }
}

function toolRecord(projectId: string, directoryKey: string, tool: ReportToolNode, scopeAll: boolean): LedgerRecord {
  return {
    key: `tool:${projectId}:${directoryKey}:${tool.toolId}`,
    kind: 'tool',
    name: tool.toolName,
    detail: `${tool.sessions.length} 个会话`,
    detailPlacement: 'inline',
    toolIcon: iconName(tool.iconKey),
    paddingLeft: scopeAll ? 68 : 44,
    totals: toTotals(tool.usage),
    children: tool.sessions.map((session) => sessionRecord(projectId, directoryKey, tool.toolId, session, scopeAll)),
  }
}

function sessionRecord(
  projectId: string,
  directoryKey: string,
  toolId: string,
  session: ReportSessionNode,
  scopeAll: boolean,
): LedgerRecord {
  return {
    key: `session:${projectId}:${directoryKey}:${toolId}:${session.sessionKey}`,
    kind: 'session',
    name: session.label,
    detail: session.label === session.timeLabel ? `${session.models.length} 个模型` : `${session.timeLabel} · ${session.models.length} 个模型`,
    detailPlacement: 'inline',
    toolIcon: null,
    paddingLeft: scopeAll ? 92 : 68,
    totals: toTotals(session.usage),
    children: session.models.map((model) => ({
      key: `model:${projectId}:${directoryKey}:${toolId}:${session.sessionKey}:${model.model ?? ''}`,
      kind: 'model' as const,
      name: model.model ?? '未标明模型',
      detail: null,
      detailPlacement: 'block' as const,
      toolIcon: null,
      paddingLeft: scopeAll ? 116 : 92,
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

function totalLabel(scopeAll: boolean, pendingInScope: boolean, omittedCount: number): string {
  if (!scopeAll) {
    return omittedCount > 0 ? '当前项目总计（不含已排除工作区）' : '当前项目总计'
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

function emptyMessage(hasRows: boolean, pendingInScope: boolean): string | null {
  if (hasRows) {
    return null
  }
  if (pendingInScope) {
    return '当前范围没有已归属的项目记录。'
  }
  return '当前范围尚无已采集的工作区记录。'
}
