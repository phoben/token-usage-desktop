import type {
  ReportDailyTrend,
  ReportDailyTrendSlice,
  ReportMetric,
  ReportProjectNode,
  ReportUsage,
  UsageReport,
} from '@shared/contracts/usage-report'
import type { UsageTotals } from './types'
import { mergeUsage } from './present-report'

export type OverviewSegment = {
  readonly id: string
  readonly label: string
  readonly total: number | null
  readonly today: number | null
  readonly share: number | null
  readonly iconKey: string | null
  readonly meta: string | null
}

export type OverviewComposition = {
  readonly input: number | null
  readonly output: number | null
  readonly cache: number | null
  readonly total: number | null
  readonly inputShare: number | null
  readonly outputShare: number | null
  readonly cacheShare: number | null
}

export type OverviewTrendSlice = {
  readonly key: string
  readonly label: string
  readonly iconKey: string | null
  readonly total: number | null
  readonly durationMs: number | null
  readonly durationUnsupported: boolean
}

export type OverviewTrendPoint = {
  readonly day: string
  readonly label: string
  readonly total: number | null
  readonly durationMs: number | null
  readonly durationUnsupported: boolean
  readonly inRange: boolean
  readonly tools: readonly OverviewTrendSlice[]
  readonly models: readonly OverviewTrendSlice[]
}

export type OverviewTrend = {
  readonly caption: string
  readonly extended: boolean
  readonly rangeStartDay: string
  readonly rangeEndDay: string
  readonly peak: number | null
  readonly points: readonly OverviewTrendPoint[]
}

export type OverviewView = {
  readonly totals: UsageTotals | null
  readonly allToday: number | null
  readonly todayShareOfRange: number | null
  readonly unassignedCount: number
  readonly unassignedTotal: number | null
  readonly groups: readonly OverviewSegment[]
  readonly tools: readonly OverviewSegment[]
  readonly projects: readonly OverviewSegment[]
  readonly todayLeaders: readonly OverviewSegment[]
  readonly composition: OverviewComposition
  readonly trend: OverviewTrend
  readonly hasData: boolean
  readonly rangeHasKnownUsage: boolean
  readonly latestKnownTrendDay: string | null
  readonly latestKnownTrendLabel: string | null
}

const TOP_PROJECTS = 10
const TOP_TODAY = 6

export function presentOverview(report: UsageReport): OverviewView {
  const totals = toTotals(report.totals)
  const grandTotal = totals.total
  const allToday = metricNumber(report.allToday)
  const projectById = new Map(report.projectsInScope.map((project) => [project.projectId, project]))
  const todayByProject = new Map(
    report.projectReferences.map((project) => [project.projectId, metricNumber(project.today)]),
  )

  const groups = report.sidebarLayout.map((group) => {
    const children = group.projects
      .map((entry) => projectById.get(entry.projectId))
      .filter((project): project is ReportProjectNode => project !== undefined)
      .map((project) => toTotals(project.usage))
    const merged = mergeUsage(children)
    const groupToday = metricNumber(group.today)
    return segment(group.groupId, group.name, merged.total, groupToday, grandTotal, null, `${String(group.projects.length)} 个仓库`)
  })

  const distributionGrandTotal = mergeUsage(report.toolDistribution.map((tool) => toTotals(tool.usage))).total
  const tools = [...report.toolDistribution]
    .map((tool) =>
      segment(tool.toolId, tool.toolName, metricNumber(tool.usage.total), null, distributionGrandTotal, tool.iconKey, null),
    )
    .filter((item) => item.total !== null && item.total > 0)
    .sort((left, right) => compareNullableDesc(left.total, right.total))

  const projects = [...report.projectsInScope]
    .map((project) => {
      const groupName = findGroupName(report, project.projectId)
      return segment(
        project.projectId,
        project.projectName,
        metricNumber(project.usage.total),
        todayByProject.get(project.projectId) ?? null,
        grandTotal,
        null,
        groupName,
      )
    })
    .sort((left, right) => compareNullableDesc(left.total, right.total))
    .slice(0, TOP_PROJECTS)

  const todayLeaders = [...report.projectsInScope]
    .map((project) =>
      segment(
        project.projectId,
        project.projectName,
        metricNumber(project.usage.total),
        todayByProject.get(project.projectId) ?? null,
        allToday,
        null,
        findGroupName(report, project.projectId),
      ),
    )
    .filter((item) => item.today !== null && item.today > 0)
    .sort((left, right) => compareNullableDesc(left.today, right.today))
    .slice(0, TOP_TODAY)

  const unassignedTotals = toTotals(report.unassignedUsage)
  const composition = buildComposition(totals)
  const trend = presentTrend(report.dailyTrend)
  const hasData =
    groups.some((item) => item.total !== null) ||
    tools.length > 0 ||
    projects.length > 0 ||
    report.unassignedWorkspaceCount > 0 ||
    trend.points.some((point) => point.total !== null)
  const inRangePoints = trend.points.filter((point) => point.inRange)
  const rangeHasKnownUsage = hasKnownAmount(totals) || inRangePoints.some((point) => point.total !== null)
  const latestKnownTrend = [...trend.points].reverse().find((point) => point.total !== null) ?? null

  return {
    totals: hasKnownAmount(totals) ? totals : null,
    allToday,
    todayShareOfRange: ratio(allToday, grandTotal),
    unassignedCount: report.unassignedWorkspaceCount,
    unassignedTotal: unassignedTotals.total,
    groups,
    tools,
    projects,
    todayLeaders,
    composition,
    trend,
    hasData,
    rangeHasKnownUsage,
    latestKnownTrendDay: latestKnownTrend?.day ?? null,
    latestKnownTrendLabel: latestKnownTrend?.label ?? null,
  }
}

export function presentTrend(daily: ReportDailyTrend): OverviewTrend {
  const extended = daily.startDay !== daily.rangeStartDay || daily.endDay !== daily.rangeEndDay
  const includeYear =
    daily.startDay.slice(0, 4) !== daily.endDay.slice(0, 4) ||
    daily.rangeStartDay.slice(0, 4) !== daily.rangeEndDay.slice(0, 4)
  const points = daily.points.map((point) => ({
    day: point.day,
    label: formatTrendLabel(point.day, includeYear),
    total: metricNumber(point.total),
    durationMs: metricNumber(point.duration),
    durationUnsupported: point.duration.state === 'unsupported',
    inRange: point.day >= daily.rangeStartDay && point.day <= daily.rangeEndDay,
    tools: point.tools.map(mapTrendSlice),
    models: point.models.map(mapTrendSlice),
  }))
  let peak: number | null = null
  for (const point of points) {
    if (point.total !== null && (peak === null || point.total > peak)) {
      peak = point.total
    }
  }
  const caption = extended
    ? `近 ${String(points.length)} 天 · 高亮当前筛选`
    : points.length <= 1
      ? formatTrendLabel(daily.rangeStartDay, includeYear)
      : `${formatTrendLabel(daily.rangeStartDay, includeYear)} — ${formatTrendLabel(daily.rangeEndDay, includeYear)}`
  return {
    caption,
    extended,
    rangeStartDay: daily.rangeStartDay,
    rangeEndDay: daily.rangeEndDay,
    peak,
    points,
  }
}

function mapTrendSlice(slice: ReportDailyTrendSlice): OverviewTrendSlice {
  return {
    key: slice.key,
    label: slice.label,
    iconKey: slice.iconKey,
    total: metricNumber(slice.total),
    durationMs: metricNumber(slice.duration),
    durationUnsupported: slice.duration.state === 'unsupported',
  }
}

function formatTrendLabel(day: string, includeYear = false): string {
  const parts = day.split('-')
  if (parts.length !== 3) {
    return day
  }
  const monthDay = `${String(Number(parts[1]))}月${String(Number(parts[2]))}日`
  return includeYear ? `${parts[0]}年${monthDay}` : monthDay
}

function segment(
  id: string,
  label: string,
  total: number | null,
  today: number | null,
  basis: number | null,
  iconKey: string | null,
  meta: string | null,
): OverviewSegment {
  return {
    id,
    label,
    total,
    today,
    share: ratio(total, basis),
    iconKey,
    meta,
  }
}

function buildComposition(totals: UsageTotals): OverviewComposition {
  const input = totals.input
  const output = totals.output
  const cache = totals.cache
  const total = totals.total
  const basis = sumKnown([input, output]) ?? total
  return {
    input,
    output,
    cache,
    total,
    inputShare: ratio(input, basis),
    outputShare: ratio(output, basis),
    cacheShare: ratio(cache, basis),
  }
}

function findGroupName(report: UsageReport, projectId: string): string | null {
  for (const group of report.sidebarLayout) {
    if (group.projects.some((project) => project.projectId === projectId)) {
      return group.name
    }
  }
  return null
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

function ratio(part: number | null, whole: number | null): number | null {
  if (part === null || whole === null || whole <= 0) {
    return null
  }
  return Math.min(1, part / whole)
}

function sumKnown(values: readonly (number | null)[]): number | null {
  let sum = 0
  let seen = false
  for (const value of values) {
    if (value === null) {
      continue
    }
    sum += value
    seen = true
  }
  return seen ? sum : null
}

function hasKnownAmount(totals: UsageTotals): boolean {
  return totals.input !== null || totals.output !== null || totals.cache !== null || totals.total !== null
}

function compareNullableDesc(left: number | null, right: number | null): number {
  if (left === null && right === null) {
    return 0
  }
  if (left === null) {
    return 1
  }
  if (right === null) {
    return -1
  }
  return right - left
}