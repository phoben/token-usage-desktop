import { calendarDaySpan } from '../../../shared/calendar-day'
import type {
  ReportDailyLedgerEntry,
  ReportQuery,
  ReportUsage,
  UsageReport,
} from '../../../shared/contracts/usage-report'
import {
  buildLedgerTree,
  ledgerScopeFromQuery,
  ledgerTreeKindLabel,
  type LedgerScope,
  type LedgerTreeKind,
  type LedgerTreeNode,
} from '../../../shared/ledger-tree'
import { sumApplicable } from './metric'

export type DailySnapshotDetail = {
  readonly kind: LedgerTreeKind
  readonly depth: number
  readonly day: string
  readonly name: string
  readonly usage: ReportUsage
}

export type SnapshotDetail = {
  readonly kind: LedgerTreeKind
  readonly depth: number
  readonly name: string
  readonly detail: string | null
  readonly usage: ReportUsage
}

export type SnapshotToolNote = {
  readonly toolId: string
  readonly displayName: string
  readonly note: string
}

export type WorkbookSnapshot = {
  readonly summary: {
    readonly title: string
    readonly startDay: string
    readonly endDay: string
    readonly projectId: string | null
    readonly groupId: string | null
    readonly scopeLabel: string
    readonly toolId: string | null
    readonly model: string | null
    readonly timeZone: string
    readonly exportedAt: string
    readonly totals: ReportUsage
    readonly unassignedCount: number
    readonly unassignedUsage: ReportUsage
    readonly detailColumnTitle: string
    readonly dailyColumnTitle: string
    readonly toolNotes: readonly SnapshotToolNote[]
  }
  readonly details: readonly SnapshotDetail[]
  readonly dailyDetails: readonly DailySnapshotDetail[]
}

export function buildWorkbookSnapshot(report: UsageReport, query: ReportQuery, exportedAt: string): WorkbookSnapshot {
  const scope = ledgerScopeFromQuery(query)
  const details = flattenExportDetailTree(buildExportDetailTree(report, scope))
  const multiDay = calendarDaySpan(query.startDay, query.endDay) >= 2
  const dailyDetails = multiDay ? flattenExportDailyTree(buildExportDailyTree(report, scope)) : []
  const scopeLabel = scopeSummaryLabel(query, report)
  const toolNotes = report.tools
    .filter(
      (tool) =>
        (query.toolId === null || tool.toolId === query.toolId) &&
        typeof tool.accountingNote === 'string' &&
        tool.accountingNote.trim().length > 0,
    )
    .map((tool) => ({
      toolId: tool.toolId,
      displayName: tool.displayName,
      note: tool.accountingNote?.trim() ?? '',
    }))
  return {
    summary: {
      title: scopeLabel,
      startDay: query.startDay,
      endDay: query.endDay,
      projectId: query.projectId,
      groupId: query.groupId,
      scopeLabel,
      toolId: query.toolId,
      model: query.model,
      timeZone: report.timeZone,
      exportedAt,
      totals: report.totals,
      unassignedCount: report.unassignedEventCount,
      unassignedUsage: report.unassignedUsage,
      detailColumnTitle: exportDetailColumnTitle(scope),
      dailyColumnTitle: exportDailyColumnTitle(),
      toolNotes,
    },
    details,
    dailyDetails,
  }
}

export function snapshotBytes(snapshot: WorkbookSnapshot): Buffer {
  return Buffer.from(stableJson(snapshot), 'utf8')
}

export function scopeSummaryLabel(query: ReportQuery, report: UsageReport): string {
  if (query.projectId !== null) {
    const project = report.projectReferences.find((item) => item.projectId === query.projectId)
    return project?.name ?? query.projectId
  }
  if (query.groupId !== null) {
    const named =
      report.groupReferences.find((item) => item.groupId === query.groupId) ??
      report.sidebarLayout.find((item) => item.groupId === query.groupId)
    return named?.name ?? query.groupId
  }
  return '全部'
}

/** Default save name: `{分组或项目名}-{日期}.xlsx`. Windows-forbidden characters are stripped. */
export function buildExportFileName(scopeLabel: string, startDay: string, endDay: string): string {
  const name = sanitizeFileNamePart(scopeLabel).slice(0, 80) || '用量'
  const datePart = startDay === endDay ? startDay : `${startDay}_${endDay}`
  return `${name}-${datePart}.xlsx`
}

export { ledgerTreeKindLabel }

function sanitizeFileNamePart(value: string): string {
  return value
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-+/g, '-')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
}

/** Detail export always starts at 仓库 (or 工作区 when a single project is selected). */
function buildExportDetailTree(report: UsageReport, scope: LedgerScope): readonly LedgerTreeNode[] {
  const tree = buildLedgerTree(report, scope)
  if (scope.kind === 'all') {
    return unwrapGroupNodes(tree)
  }
  return tree
}

/** Daily export is 日期 → 仓库 only (two levels). */
function buildExportDailyTree(report: UsageReport, scope: LedgerScope): readonly LedgerTreeNode[] {
  const entries = scopedDailyEntries(report, scope)
  if (entries.length === 0) {
    return []
  }

  type ProjectBucket = {
    readonly projectId: string | null
    readonly name: string
    readonly usages: ReportUsage[]
  }

  const byDay = new Map<string, Map<string, ProjectBucket>>()
  for (const entry of entries) {
    const projectKey = entry.projectId ?? '__unassigned__'
    const projectName = entry.projectId === null ? '待归属' : entry.projectName
    let projects = byDay.get(entry.day)
    if (projects === undefined) {
      projects = new Map()
      byDay.set(entry.day, projects)
    }
    const existing = projects.get(projectKey)
    if (existing === undefined) {
      projects.set(projectKey, {
        projectId: entry.projectId,
        name: projectName,
        usages: [entry.usage],
      })
    } else {
      existing.usages.push(entry.usage)
    }
  }

  const days = [...byDay.keys()].sort((left, right) => right.localeCompare(left))
  return days.map((day) => {
    const projects = byDay.get(day)
    const children = [...(projects?.values() ?? [])]
      .map((project) => {
        const usage = mergeUsages(project.usages)
        return {
          key: `project:${project.projectId ?? '__unassigned__'}`,
          kind: 'project' as const,
          name: project.name,
          detail: null,
          detailPlacement: 'block' as const,
          iconKey: null,
          usage,
        }
      })
      .sort((left, right) => left.name.localeCompare(right.name, 'zh'))
    return {
      key: `day:${day}`,
      kind: 'day' as const,
      name: day,
      detail: null,
      detailPlacement: 'block' as const,
      iconKey: null,
      usage: mergeUsages(children.map((child) => child.usage)),
      children,
    }
  })
}

function scopedDailyEntries(report: UsageReport, scope: LedgerScope): readonly ReportDailyLedgerEntry[] {
  const entries = report.dailyLedger
  if (scope.kind === 'project') {
    return entries.filter((entry) => entry.projectId === scope.projectId)
  }
  if (scope.kind === 'group') {
    const group = report.sidebarLayout.find((entry) => entry.groupId === scope.groupId)
    const memberIds = new Set(
      (group?.projects ?? report.projectsInScope).map((project) => project.projectId),
    )
    return entries.filter((entry) => entry.projectId !== null && memberIds.has(entry.projectId))
  }
  return entries
}

function mergeUsages(items: readonly ReportUsage[]): ReportUsage {
  return {
    input: sumApplicable(items.map((item) => item.input)),
    output: sumApplicable(items.map((item) => item.output)),
    cache: sumApplicable(items.map((item) => item.cache)),
    total: sumApplicable(items.map((item) => item.total)),
    duration: sumApplicable(items.map((item) => item.duration)),
  }
}

function unwrapGroupNodes(nodes: readonly LedgerTreeNode[]): readonly LedgerTreeNode[] {
  const rows: LedgerTreeNode[] = []
  for (const node of nodes) {
    if (node.kind === 'group') {
      rows.push(...(node.children ?? []))
      continue
    }
    rows.push(node)
  }
  return rows
}

function flattenExportDetailTree(nodes: readonly LedgerTreeNode[]): readonly SnapshotDetail[] {
  const rows: SnapshotDetail[] = []
  const walk = (items: readonly LedgerTreeNode[], depth: number): void => {
    for (const item of items) {
      rows.push({
        kind: item.kind,
        depth,
        name: item.name,
        detail: item.detail,
        usage: item.usage,
      })
      if (item.children !== undefined && item.children.length > 0) {
        walk(item.children, depth + 1)
      }
    }
  }
  walk(nodes, 0)
  return rows
}

function flattenExportDailyTree(nodes: readonly LedgerTreeNode[]): readonly DailySnapshotDetail[] {
  const rows: DailySnapshotDetail[] = []
  const walk = (items: readonly LedgerTreeNode[], depth: number, day: string): void => {
    for (const item of items) {
      const nextDay = item.kind === 'day' ? item.name : day
      rows.push({
        kind: item.kind,
        depth,
        day: nextDay,
        name: item.name,
        usage: item.usage,
      })
      if (item.children !== undefined && item.children.length > 0) {
        walk(item.children, depth + 1, nextDay)
      }
    }
  }
  walk(nodes, 0, '')
  return rows
}

function exportDetailColumnTitle(scope: LedgerScope): string {
  if (scope.kind === 'project') {
    return '工作区 / 工具 / 会话 / 模型'
  }
  return '仓库 / 工作区 / 工具 / 会话 / 模型'
}

function exportDailyColumnTitle(): string {
  return '日期 / 仓库'
}

function stableJson(value: unknown): string {
  return JSON.stringify(sortValue(value))
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortValue(item))
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortValue(record[key])
    }
    return sorted
  }
  return value
}
