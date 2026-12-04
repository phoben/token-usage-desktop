import type {
  ReportProjectNode,
  ReportQuery,
  ReportSessionNode,
  ReportToolNode,
  ReportUsage,
  ReportWorkspaceNode,
  UsageReport,
} from './contracts/usage-report'

export type LedgerScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'group'; readonly groupId: string }
  | { readonly kind: 'project'; readonly projectId: string }

export type LedgerTreeKind = 'group' | 'project' | 'workspace' | 'tool' | 'session' | 'model'

export type LedgerTreeNode = {
  readonly key: string
  readonly kind: LedgerTreeKind
  readonly name: string
  readonly detail: string | null
  readonly detailPlacement: 'inline' | 'block'
  readonly iconKey: string | null
  readonly usage: ReportUsage
  readonly children?: readonly LedgerTreeNode[]
}

export function ledgerScopeFromQuery(query: Pick<ReportQuery, 'projectId' | 'groupId'>): LedgerScope {
  if (query.projectId !== null) {
    return { kind: 'project', projectId: query.projectId }
  }
  if (query.groupId !== null) {
    return { kind: 'group', groupId: query.groupId }
  }
  return { kind: 'all' }
}

export function buildLedgerTree(report: UsageReport, scope: LedgerScope): readonly LedgerTreeNode[] {
  if (scope.kind === 'all') {
    return allScopeNodes(report)
  }
  if (scope.kind === 'group') {
    return groupScopeNodes(report, scope.groupId)
  }
  const selected = report.projectsInScope.find((project) => project.projectId === scope.projectId)
  return (selected?.workspaces ?? []).map((workspace) => workspaceNode(scope.projectId, workspace, 'project'))
}

export function flattenLedgerTree(nodes: readonly LedgerTreeNode[]): readonly LedgerTreeNode[] {
  const rows: LedgerTreeNode[] = []
  const walk = (items: readonly LedgerTreeNode[]): void => {
    for (const item of items) {
      rows.push(item)
      if (item.children !== undefined && item.children.length > 0) {
        walk(item.children)
      }
    }
  }
  walk(nodes)
  return rows
}

export function ledgerTreeFirstColumnTitle(scope: LedgerScope): string {
  if (scope.kind === 'all') {
    return '分组 / 仓库 / 工作区 / 工具 / 会话 / 模型'
  }
  if (scope.kind === 'group') {
    return '仓库 / 工作区 / 工具 / 会话 / 模型'
  }
  return '工作区 / 工具 / 会话 / 模型'
}

export function ledgerTreeKindLabel(kind: LedgerTreeKind): string {
  switch (kind) {
    case 'group':
      return '分组'
    case 'project':
      return '仓库'
    case 'workspace':
      return '工作区'
    case 'tool':
      return '工具'
    case 'session':
      return '会话'
    case 'model':
      return '模型'
  }
}

type PaddingMode = 'all' | 'group' | 'project'

function allScopeNodes(report: UsageReport): LedgerTreeNode[] {
  if (report.sidebarLayout.length === 0) {
    return report.projectsInScope.map((project) => projectNode(project, 'all'))
  }
  const projectById = new Map(report.projectsInScope.map((project) => [project.projectId, project]))
  return report.sidebarLayout.map((group) => ({
    key: `group:${group.groupId}`,
    kind: 'group',
    name: group.name,
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: mergeUsage(
      group.projects
        .map((entry) => projectById.get(entry.projectId))
        .filter((project): project is ReportProjectNode => project !== undefined)
        .map((project) => project.usage),
    ),
    children: group.projects
      .map((entry) => projectById.get(entry.projectId))
      .filter((project): project is ReportProjectNode => project !== undefined)
      .map((project) => projectNode(project, 'all')),
  }))
}

function groupScopeNodes(report: UsageReport, groupId: string): LedgerTreeNode[] {
  const projectById = new Map(report.projectsInScope.map((project) => [project.projectId, project]))
  const group = report.sidebarLayout.find((entry) => entry.groupId === groupId)
  if (group !== undefined) {
    return group.projects
      .map((entry) => projectById.get(entry.projectId))
      .filter((project): project is ReportProjectNode => project !== undefined)
      .map((project) => projectNode(project, 'group'))
  }
  return report.projectsInScope.map((project) => projectNode(project, 'group'))
}

function projectNode(project: ReportProjectNode, mode: 'all' | 'group'): LedgerTreeNode {
  return {
    key: `project:${project.projectId}`,
    kind: 'project',
    name: project.projectName,
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: project.usage,
    children: project.workspaces.map((workspace) => workspaceNode(project.projectId, workspace, mode)),
  }
}

function workspaceNode(projectId: string, workspace: ReportWorkspaceNode, mode: PaddingMode): LedgerTreeNode {
  return {
    key: `workspace:${projectId}:${workspace.directoryKey}`,
    kind: 'workspace',
    name: workspace.name,
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: workspace.usage,
    children: workspace.tools.map((tool) => toolNode(projectId, workspace.directoryKey, tool, mode)),
  }
}

function toolNode(projectId: string, directoryKey: string, tool: ReportToolNode, _mode: PaddingMode): LedgerTreeNode {
  return {
    key: `tool:${projectId}:${directoryKey}:${tool.toolId}`,
    kind: 'tool',
    name: tool.toolName,
    detail: `${String(tool.sessions.length)} 个会话`,
    detailPlacement: 'inline',
    iconKey: tool.iconKey,
    usage: tool.usage,
    children: tool.sessions.map((session) => sessionNode(projectId, directoryKey, tool.toolId, session)),
  }
}

function sessionNode(
  projectId: string,
  directoryKey: string,
  toolId: string,
  session: ReportSessionNode,
): LedgerTreeNode {
  return {
    key: `session:${projectId}:${directoryKey}:${toolId}:${session.sessionKey}`,
    kind: 'session',
    name: session.label,
    detail:
      session.label === session.timeLabel
        ? `${String(session.models.length)} 个模型`
        : `${session.timeLabel} · ${String(session.models.length)} 个模型`,
    detailPlacement: 'inline',
    iconKey: null,
    usage: session.usage,
    children: session.models.map((model) => ({
      key: `model:${projectId}:${directoryKey}:${toolId}:${session.sessionKey}:${model.model ?? ''}`,
      kind: 'model',
      name: model.model ?? '未标明模型',
      detail: null,
      detailPlacement: 'block',
      iconKey: null,
      usage: model.usage,
    })),
  }
}

function mergeUsage(items: readonly ReportUsage[]): ReportUsage {
  return items.reduce(
    (left, right) => ({
      input: addMetric(left.input, right.input),
      output: addMetric(left.output, right.output),
      cache: addMetric(left.cache, right.cache),
      total: addMetric(left.total, right.total),
      duration: addMetric(left.duration, right.duration),
    }),
    {
      input: { state: 'unknown' },
      output: { state: 'unknown' },
      cache: { state: 'unknown' },
      total: { state: 'unknown' },
      duration: { state: 'unknown' },
    },
  )
}

function addMetric(
  left: ReportUsage['input'],
  right: ReportUsage['input'],
): ReportUsage['input'] {
  if (left.state === 'known' && right.state === 'known') {
    return { state: 'known', value: left.value + right.value }
  }
  if (left.state === 'unknown' && right.state === 'unknown') {
    return { state: 'unknown' }
  }
  if (left.state === 'unsupported' && right.state === 'unsupported') {
    return { state: 'unsupported' }
  }
  if (left.state === 'unknown' && right.state === 'unsupported') {
    return right
  }
  if (left.state === 'unsupported' && right.state === 'unknown') {
    return left
  }
  if (left.state === 'known' && right.state === 'unknown') {
    return left
  }
  if (left.state === 'unknown' && right.state === 'known') {
    return right
  }
  if (left.state === 'known' && right.state === 'unsupported') {
    return left
  }
  if (left.state === 'unsupported' && right.state === 'known') {
    return right
  }
  return { state: 'unknown' }
}