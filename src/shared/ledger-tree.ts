import type {
  ReportDailyLedgerEntry,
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

export type LedgerTreeKind = 'group' | 'project' | 'workspace' | 'tool' | 'session' | 'model' | 'day'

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
  return (selected?.workspaces ?? []).map((workspace) => workspaceNode(scope.projectId, workspace))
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
    case 'day':
      return '日期'
  }
}

export function dailyLedgerTreeFirstColumnTitle(scope: LedgerScope): string {
  if (scope.kind === 'all') {
    return '分组 / 仓库 / 日期 / 工具 / 模型'
  }
  if (scope.kind === 'group') {
    return '仓库 / 日期 / 工具 / 模型'
  }
  return '日期 / 工具 / 模型'
}

export function buildDailyLedgerTree(report: UsageReport, scope: LedgerScope): readonly LedgerTreeNode[] {
  if (report.dailyLedger.length === 0) {
    return []
  }
  const entries = dailyEntriesForScope(report.dailyLedger, scope, report)
  if (entries.length === 0) {
    return []
  }
  if (scope.kind === 'project') {
    return dayToolModelNodes(entries)
  }
  if (scope.kind === 'group') {
    return projectDayNodes(entries, scope.groupId, report)
  }
  return allDailyNodes(entries, report)
}

export type DailyLedgerFlatRow = {
  readonly kind: LedgerTreeKind
  readonly day: string
  readonly name: string
  readonly tool: string
  readonly model: string
  readonly usage: ReportUsage
}

export function flattenDailyLedgerTree(nodes: readonly LedgerTreeNode[]): readonly DailyLedgerFlatRow[] {
  const rows: DailyLedgerFlatRow[] = []
  const walk = (items: readonly LedgerTreeNode[], day: string, tool: string): void => {
    for (const item of items) {
      let nextDay = day
      let nextTool = tool
      if (item.kind === 'day') {
        nextDay = item.name
      }
      if (item.kind === 'tool') {
        nextTool = item.name
      }
      rows.push({
        kind: item.kind,
        day: nextDay,
        name: item.name,
        tool: item.kind === 'tool' || item.kind === 'model' ? nextTool : '',
        model: item.kind === 'model' ? item.name : '',
        usage: item.usage,
      })
      if (item.children !== undefined && item.children.length > 0) {
        walk(item.children, nextDay, nextTool)
      }
    }
  }
  walk(nodes, '', '')
  return rows
}

function dailyEntriesForScope(
  entries: readonly ReportDailyLedgerEntry[],
  scope: LedgerScope,
  report: UsageReport,
): readonly ReportDailyLedgerEntry[] {
  if (scope.kind === 'project') {
    return entries.filter((entry) => entry.projectId === scope.projectId)
  }
  if (scope.kind === 'group') {
    const memberIds = groupMemberIds(report, scope.groupId)
    return entries.filter((entry) => entry.projectId !== null && memberIds.has(entry.projectId))
  }
  return entries
}

function groupMemberIds(report: UsageReport, groupId: string): ReadonlySet<string> {
  const group = report.sidebarLayout.find((entry) => entry.groupId === groupId)
  if (group === undefined) {
    return new Set(report.projectsInScope.map((project) => project.projectId))
  }
  return new Set(group.projects.map((project) => project.projectId))
}

function allDailyNodes(entries: readonly ReportDailyLedgerEntry[], report: UsageReport): LedgerTreeNode[] {
  const attributed = entries.filter((entry) => entry.projectId !== null)
  const unassigned = entries.filter((entry) => entry.projectId === null)
  const byProject = groupEntriesByProject(attributed)
  const nodes: LedgerTreeNode[] = []
  if (report.sidebarLayout.length === 0) {
    nodes.push(...[...byProject.entries()].map(([projectId, projectEntries]) => projectDailyNode(projectId, projectEntries)))
  } else {
    for (const group of report.sidebarLayout) {
      const children = group.projects
        .map((project) => {
          const projectEntries = byProject.get(project.projectId)
          if (projectEntries === undefined || projectEntries.length === 0) {
            return null
          }
          return projectDailyNode(project.projectId, projectEntries)
        })
        .filter((node): node is LedgerTreeNode => node !== null)
      if (children.length === 0) {
        continue
      }
      nodes.push({
        key: `group:${group.groupId}`,
        kind: 'group',
        name: group.name,
        detail: null,
        detailPlacement: 'block',
        iconKey: null,
        usage: mergeUsage(children.map((child) => child.usage)),
        children,
      })
    }
  }
  if (unassigned.length > 0) {
    nodes.push(unassignedProjectDailyNode(unassigned))
  }
  return nodes
}

function projectDayNodes(
  entries: readonly ReportDailyLedgerEntry[],
  groupId: string,
  report: UsageReport,
): LedgerTreeNode[] {
  const memberIds = groupMemberIds(report, groupId)
  const byProject = groupEntriesByProject(entries.filter((entry) => entry.projectId !== null && memberIds.has(entry.projectId)))
  return [...byProject.entries()].map(([projectId, projectEntries]) => projectDailyNode(projectId, projectEntries))
}

function groupEntriesByProject(entries: readonly ReportDailyLedgerEntry[]): Map<string, ReportDailyLedgerEntry[]> {
  const map = new Map<string, ReportDailyLedgerEntry[]>()
  for (const entry of entries) {
    if (entry.projectId === null) {
      continue
    }
    const bucket = map.get(entry.projectId)
    if (bucket === undefined) {
      map.set(entry.projectId, [entry])
    } else {
      bucket.push(entry)
    }
  }
  return map
}

function projectDailyNode(projectId: string, entries: readonly ReportDailyLedgerEntry[]): LedgerTreeNode {
  const name = entries[0]?.projectName ?? projectId
  const children = dayToolModelNodes(entries)
  return {
    key: `project:${projectId}`,
    kind: 'project',
    name,
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: mergeUsage(children.map((child) => child.usage)),
    children,
  }
}

function unassignedProjectDailyNode(entries: readonly ReportDailyLedgerEntry[]): LedgerTreeNode {
  const children = dayToolModelNodes(entries)
  return {
    key: 'project:__unassigned__',
    kind: 'project',
    name: '待归属',
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: mergeUsage(children.map((child) => child.usage)),
    children,
  }
}

function dayToolModelNodes(entries: readonly ReportDailyLedgerEntry[]): LedgerTreeNode[] {
  const byDay = new Map<string, ReportDailyLedgerEntry[]>()
  for (const entry of entries) {
    const bucket = byDay.get(entry.day)
    if (bucket === undefined) {
      byDay.set(entry.day, [entry])
    } else {
      bucket.push(entry)
    }
  }
  const days = [...byDay.keys()].sort((left, right) => right.localeCompare(left))
  return days.map((day) => {
    const dayEntries = byDay.get(day) ?? []
    const tools = toolModelNodesForDay(day, dayEntries)
    return {
      key: `day:${day}`,
      kind: 'day',
      name: day,
      detail: null,
      detailPlacement: 'block',
      iconKey: null,
      usage: mergeUsage(dayEntries.map((entry) => entry.usage)),
      children: tools,
    }
  })
}

function toolModelNodesForDay(day: string, entries: readonly ReportDailyLedgerEntry[]): LedgerTreeNode[] {
  const byTool = new Map<string, ReportDailyLedgerEntry[]>()
  for (const entry of entries) {
    const bucket = byTool.get(entry.toolId)
    if (bucket === undefined) {
      byTool.set(entry.toolId, [entry])
    } else {
      bucket.push(entry)
    }
  }
  return [...byTool.entries()]
    .map(([toolId, toolEntries]) => {
      const first = toolEntries[0]
      const models = toolEntries
        .map((entry) => ({
          key: `model:${day}:${toolId}:${entry.model ?? ''}`,
          kind: 'model' as const,
          name: entry.model ?? '未标明模型',
          detail: null,
          detailPlacement: 'block' as const,
          iconKey: null,
          usage: entry.usage,
        }))
        .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
      return {
        key: `tool:${day}:${toolId}`,
        kind: 'tool' as const,
        name: first?.toolName ?? toolId,
        detail: `${String(models.length)} 个模型`,
        detailPlacement: 'inline' as const,
        iconKey: first?.iconKey ?? null,
        usage: mergeUsage(toolEntries.map((entry) => entry.usage)),
        children: models,
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
}


function allScopeNodes(report: UsageReport): LedgerTreeNode[] {
  if (report.sidebarLayout.length === 0) {
    return report.projectsInScope.map((project) => projectNode(project))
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
      .map((project) => projectNode(project)),
  }))
}

function groupScopeNodes(report: UsageReport, groupId: string): LedgerTreeNode[] {
  const projectById = new Map(report.projectsInScope.map((project) => [project.projectId, project]))
  const group = report.sidebarLayout.find((entry) => entry.groupId === groupId)
  if (group !== undefined) {
    return group.projects
      .map((entry) => projectById.get(entry.projectId))
      .filter((project): project is ReportProjectNode => project !== undefined)
      .map((project) => projectNode(project))
  }
  return report.projectsInScope.map((project) => projectNode(project))
}

function projectNode(project: ReportProjectNode): LedgerTreeNode {
  return {
    key: `project:${project.projectId}`,
    kind: 'project',
    name: project.projectName,
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: project.usage,
    children: project.workspaces.map((workspace) => workspaceNode(project.projectId, workspace)),
  }
}

function workspaceNode(projectId: string, workspace: ReportWorkspaceNode): LedgerTreeNode {
  return {
    key: `workspace:${projectId}:${workspace.directoryKey}`,
    kind: 'workspace',
    name: workspace.name,
    detail: null,
    detailPlacement: 'block',
    iconKey: null,
    usage: workspace.usage,
    children: workspace.tools.map((tool) => toolNode(projectId, workspace.directoryKey, tool)),
  }
}

function toolNode(projectId: string, directoryKey: string, tool: ReportToolNode): LedgerTreeNode {
  return {
    key: `tool:${projectId}:${directoryKey}:${tool.toolId}`,
    kind: 'tool',
    name: tool.toolName,
    detail: `${String(sessionCount(tool))} 个会话`,
    detailPlacement: 'inline',
    iconKey: tool.iconKey,
    usage: tool.usage,
    children: tool.sessions.map((session) => sessionNode(projectId, directoryKey, tool.toolId, session)),
  }
}

function sessionCount(tool: ReportToolNode): number {
  return tool.sessions.length > 0 ? tool.sessions.length : tool.sessionCount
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