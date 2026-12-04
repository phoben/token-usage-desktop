import type { ReportMetric, ReportQuery, ReportUsage, UsageReport } from '../../../shared/contracts/usage-report'

export type SnapshotDetail = {
  readonly group: string
  readonly tool: string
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
  }
  readonly details: readonly SnapshotDetail[]
}

export function buildWorkbookSnapshot(report: UsageReport, query: ReportQuery, exportedAt: string): WorkbookSnapshot {
  const unassigned = new Map<string, ReportUsage>()
  for (const item of report.unassigned) {
    const current = unassigned.get(item.toolName)
    unassigned.set(item.toolName, current === undefined ? item.usage : addUsage(current, item.usage))
  }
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
    },
    details: [
      ...report.projectsInScope.flatMap((project) =>
        project.tools.map((tool) => ({ group: project.projectName, tool: tool.toolName, usage: tool.usage })),
      ),
      ...[...unassigned.entries()].map(([tool, usage]) => ({ group: '待归属', tool, usage })),
    ],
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

function addUsage(left: ReportUsage, right: ReportUsage): ReportUsage {
  return {
    input: addMetric(left.input, right.input),
    output: addMetric(left.output, right.output),
    cache: addMetric(left.cache, right.cache),
    total: addMetric(left.total, right.total),
    duration: addMetric(left.duration, right.duration),
  }
}

function addMetric(left: ReportMetric, right: ReportMetric): ReportMetric {
  if (left.state === 'known' && right.state === 'known') {
    return { state: 'known', value: left.value + right.value }
  }
  return { state: 'unknown' }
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
