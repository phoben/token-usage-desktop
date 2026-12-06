import { calendarDaySpan } from '../../../shared/calendar-day'
import type { ReportQuery, ReportUsage, UsageReport } from '../../../shared/contracts/usage-report'
import {
  buildDailyLedgerTree,
  buildLedgerTree,
  flattenDailyLedgerTree,
  flattenLedgerTree,
  ledgerScopeFromQuery,
  ledgerTreeFirstColumnTitle,
  ledgerTreeKindLabel,
  type LedgerTreeKind,
} from '../../../shared/ledger-tree'

export type DailySnapshotDetail = {
  readonly kind: LedgerTreeKind
  readonly day: string
  readonly name: string
  readonly tool: string
  readonly model: string
  readonly usage: ReportUsage
}

export type SnapshotDetail = {
  readonly kind: LedgerTreeKind
  readonly name: string
  readonly detail: string | null
  readonly usage: ReportUsage
}

export type WorkbookSnapshot = {
  readonly summary: {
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
  }
  readonly details: readonly SnapshotDetail[]
  readonly dailyDetails: readonly DailySnapshotDetail[]
}

export function buildWorkbookSnapshot(report: UsageReport, query: ReportQuery, exportedAt: string): WorkbookSnapshot {
  const scope = ledgerScopeFromQuery(query)
  const details = flattenLedgerTree(buildLedgerTree(report, scope)).map((row) => ({
    kind: row.kind,
    name: row.name,
    detail: row.detail,
    usage: row.usage,
  }))
  const multiDay = calendarDaySpan(query.startDay, query.endDay) >= 2
  const dailyDetails = multiDay
    ? flattenDailyLedgerTree(buildDailyLedgerTree(report, scope)).map((row) => ({
        kind: row.kind,
        day: row.day,
        name: row.name,
        tool: row.tool,
        model: row.model,
        usage: row.usage,
      }))
    : []
  return {
    summary: {
      startDay: query.startDay,
      endDay: query.endDay,
      projectId: query.projectId,
      groupId: query.groupId,
      scopeLabel: scopeSummaryLabel(query, report),
      toolId: query.toolId,
      model: query.model,
      timeZone: report.timeZone,
      exportedAt,
      totals: report.totals,
      unassignedCount: report.unassignedEventCount,
      unassignedUsage: report.unassignedUsage,
      detailColumnTitle: ledgerTreeFirstColumnTitle(scope),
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
    const group = report.groupReferences.find((item) => item.groupId === query.groupId)
    return group?.name ?? query.groupId
  }
  return '全部'
}

export { ledgerTreeKindLabel }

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