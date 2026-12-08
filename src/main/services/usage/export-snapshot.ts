import { calendarDaySpan } from '../../../shared/calendar-day'
import type { ReportQuery, ReportUsage, UsageReport } from '../../../shared/contracts/usage-report'
import {
  buildDailyLedgerTree,
  buildLedgerTree,
  ledgerScopeFromQuery,
  ledgerTreeKindLabel,
  type LedgerScope,
  type LedgerTreeKind,
  type LedgerTreeNode,
} from '../../../shared/ledger-tree'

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
      dailyColumnTitle: exportDailyColumnTitle(scope),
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

/** Daily export is 仓库 → 日期 only. */
function buildExportDailyTree(report: UsageReport, scope: LedgerScope): readonly LedgerTreeNode[] {
  const tree = buildDailyLedgerTree(report, scope)
  const projects = scope.kind === 'all' ? unwrapGroupNodes(tree) : tree
  return projects.map((project) => ({
    ...project,
    children: (project.children ?? []).map((day) => ({
      key: day.key,
      kind: day.kind,
      name: day.name,
      detail: day.detail,
      detailPlacement: day.detailPlacement,
      iconKey: day.iconKey,
      usage: day.usage,
    })),
  }))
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

function exportDailyColumnTitle(scope: LedgerScope): string {
  if (scope.kind === 'project') {
    return '日期'
  }
  return '仓库 / 日期'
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
