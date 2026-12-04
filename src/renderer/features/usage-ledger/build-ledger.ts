import { addTotals, sumTools } from './format'
import type { LedgerRecord, LedgerView, ProjectRow, ToolEntry, UsageTotals } from './types'

const sourceNote =
  '归属到同一项目的来源：主目录 · 工作树 A · 工作树 B · 已核验的独立克隆。当前样例没有各工作区的独立用量，接入后按真实工作区分别列示。'

type BuildInput = {
  projects: readonly ProjectRow[]
  projectFilter: string
  toolFilter: string
  modelFilter: string
  hasSample: boolean
}

export function buildLedger(input: BuildInput): LedgerView {
  const scopeAll = input.projectFilter === 'all'
  const visible = input.hasSample ? filterProjects(input) : []
  const pendingInScope = visible.some((project) => project.id === 'unassigned')
  const totals = visible.length === 0 ? null : visible.map((project) => sumTools(project.tools)).reduce(addTotals)
  const attributed = visible.filter((project) => project.id !== 'unassigned')
  const records = attributed.flatMap((project) => {
    const workspace = workspaceNode(project, scopeAll)
    if (!scopeAll) {
      return [workspace]
    }
    return [projectNode(project, workspace)]
  })

  return {
    records,
    totals,
    pendingInScope,
    ledgerTitle: scopeAll ? '项目账本' : '工作区账本',
    firstColumnTitle: scopeAll ? '项目 / 工作区 / 工具 / 模型' : '工作区 / 工具 / 模型',
    totalLabel: totalLabel(scopeAll, pendingInScope),
    exclusionNote: null,
    reportMessage: reportMessage(visible.length > 0, input.hasSample),
    emptyMessage: emptyMessage(visible.length > 0, input.hasSample),
  }
}

function filterProjects(input: BuildInput): ProjectRow[] {
  return input.projects
    .filter((project) => input.projectFilter === 'all' || project.id === input.projectFilter)
    .map((project) => ({
      ...project,
      tools: project.tools.filter(
        (tool) =>
          (input.toolFilter === 'all' || tool.name === input.toolFilter) &&
          (input.modelFilter === 'all' || tool.model === input.modelFilter),
      ),
    }))
    .filter((project) => project.tools.length > 0)
}

function projectNode(project: ProjectRow, workspace: LedgerRecord): LedgerRecord {
  return {
    key: `project:${project.id}`,
    kind: 'project',
    name: project.name,
    detail: '项目汇总 · 展开查看工作区',
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: 20,
    totals: sumTools(project.tools),
    children: [workspace],
  }
}

function workspaceNode(project: ProjectRow, scopeAll: boolean): LedgerRecord {
  const children = toolNodes(project, scopeAll)
  if (project.id === 'aoy') {
    children.push({
      key: `note:${project.id}`,
      kind: 'note',
      name: sourceNote,
      detail: null,
      detailPlacement: 'block',
      toolIcon: null,
      paddingLeft: 20,
      totals: null,
    })
  }
  return {
    key: `workspace:${project.id}`,
    kind: 'workspace',
    name: '工作区名称待解析',
    detail: '样例数据尚无逐工作区数值',
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: scopeAll ? 38 : 20,
    totals: sumTools(project.tools),
    children,
  }
}

function toolNodes(project: ProjectRow, scopeAll: boolean): LedgerRecord[] {
  const grouped = new Map<string, Map<string, ToolEntry[]>>()
  for (const tool of project.tools) {
    const models = grouped.get(tool.name) ?? new Map<string, ToolEntry[]>()
    const entries = models.get(tool.model) ?? []
    entries.push(tool)
    models.set(tool.model, entries)
    grouped.set(tool.name, models)
  }

  const nodes: LedgerRecord[] = []
  for (const [toolName, models] of grouped) {
    const modelNodes: LedgerRecord[] = []
    for (const [modelName, entries] of models) {
      modelNodes.push({
        key: `model:${project.id}:${toolName}:${modelName}`,
        kind: 'model',
        name: modelName,
        detail: null,
        detailPlacement: 'block',
        toolIcon: null,
        paddingLeft: scopeAll ? 106 : 88,
        totals: sumTools(entries),
      })
    }
    const toolEntries = [...models.values()].flat()
    nodes.push({
      key: `tool:${project.id}:${toolName}`,
      kind: 'tool',
      name: toolName,
      detail: `${models.size} 个模型`,
      detailPlacement: 'inline',
      toolIcon: toolName === 'Codex' ? 'codex' : 'claude',
      paddingLeft: scopeAll ? 66 : 48,
      totals: sumTools(toolEntries),
      children: modelNodes,
    })
  }
  return nodes
}

function totalLabel(scopeAll: boolean, pendingInScope: boolean): string {
  if (!scopeAll) {
    return '当前项目总计'
  }
  return pendingInScope ? '当前范围总计（含待归属）' : '当前范围总计'
}

function reportMessage(hasRows: boolean, hasSample: boolean): string | null {
  if (hasRows) {
    return null
  }
  return hasSample ? '当前筛选没有匹配的样例记录，可调整工具或模型。' : '所选日期尚无已采集记录；历史来源仍可能在回填。'
}

function emptyMessage(hasRows: boolean, hasSample: boolean): string | null {
  if (hasRows) {
    return null
  }
  return hasSample ? '当前筛选没有匹配的工作区记录。' : '当前日期尚无已采集的工作区记录。'
}

export function projectTodayTotal(projects: readonly ProjectRow[], projectId: string): number | null {
  const source = projectId === 'all' ? projects : projects.filter((project) => project.id === projectId)
  return source.map((project) => sumTools(project.tools)).reduce(addTotals, emptyNumericTotals()).total
}

function emptyNumericTotals(): UsageTotals {
  return { input: 0, output: 0, cache: 0, durationMs: null, total: 0 }
}

export type { UsageTotals }
