import { enumerateCalendarDays } from '@shared/calendar-day'
import { formatDurationHhMmSs } from '@shared/format-duration-clock'
import type { ReportMetric, ReportToolNode, ReportUsage, UsageReport } from '@shared/contracts/usage-report'
import { buildLedgerTree, type LedgerTreeNode } from '@shared/ledger-tree'
import { mergeUsage, presentReport } from './present-report'
import { parseScopeFilter } from './scope-filter'
import type { UsageTotals } from './types'

export type SharePosterMetric = {
  readonly key: 'input' | 'output' | 'cache' | 'duration'
  readonly label: string
  readonly value: string
}

export type SharePosterDay = {
  readonly label: string
  readonly usage: string
  readonly duration: string
}

export type SharePosterTool = {
  readonly name: string
  readonly iconKey: string | null
  readonly share: number
  readonly usage: string
}

export type SharePosterModel = {
  readonly name: string
  readonly usage: string
}

export type SharePoster = {
  readonly title: string
  readonly rangeLabel: string
  readonly dayCountLabel: string
  readonly total: string
  readonly metrics: readonly SharePosterMetric[]
  readonly showDaily: boolean
  readonly curve: string | null
  readonly days: readonly SharePosterDay[]
  readonly tools: readonly SharePosterTool[]
  readonly models: readonly SharePosterModel[]
}

export function presentSharePoster(input: {
  report: UsageReport
  scopeId: string
  title: string
  startDay: string
  endDay: string
}): SharePoster {
  const totals = presentReport(input.report, input.scopeId).totals
  const days = calendarDays(input.startDay, input.endDay)
  const showDaily = days.length > 1
  const byDay = new Map(input.report.dailyTrend.points.map((point) => [point.day, point]))
  const dayRows = days.map((day) => {
    const point = byDay.get(day)
    return {
      label: monthDay(day),
      usage: formatToken(point === undefined ? null : metricNumber(point.total)),
      duration: formatDuration(point === undefined ? null : point.duration),
    }
  })
  const curveValues = days.map((day) => {
    const point = byDay.get(day)
    return point === undefined ? null : metricNumber(point.total)
  })
  const named =
    input.report.toolDistribution.length > 0
      ? collectDistribution(input.report.toolDistribution)
      : collectNamed(buildLedgerTree(input.report, toTreeScope(input.scopeId)))
  const toolBasis = totals?.total ?? null
  const tools = [...named.tools.values()]
    .sort(byKnownTotal)
    .map((item) => ({
      name: item.name,
      iconKey: item.iconKey,
      share: ratio(item.totals.total, toolBasis),
      usage: formatToken(item.totals.total),
    }))
  const models = [...named.models.values()].sort(byKnownTotal).map((item) => ({
    name: item.name,
    usage: formatToken(item.totals.total),
  }))

  return {
    title: input.title,
    rangeLabel: input.startDay === input.endDay ? input.startDay : `${input.startDay} — ${input.endDay}`,
    dayCountLabel: `${String(days.length)} 日`,
    total: formatToken(totals?.total ?? null),
    metrics: [
      { key: 'input', label: '输入 Token', value: formatToken(totals?.input ?? null) },
      { key: 'output', label: '输出 Token', value: formatToken(totals?.output ?? null) },
      { key: 'cache', label: '缓存命中', value: formatToken(totals?.cache ?? null) },
      { key: 'duration', label: '总耗时', value: formatDurationValue(totals) },
    ],
    showDaily,
    curve: smoothCurve(curveValues),
    days: showDaily ? dayRows : [],
    tools,
    models,
  }
}

function calendarDays(startDay: string, endDay: string): readonly string[] {
  if (startDay > endDay) {
    return [startDay]
  }
  return enumerateCalendarDays(startDay, endDay)
}

function toTreeScope(scopeId: string): { kind: 'all' } | { kind: 'group'; groupId: string } | { kind: 'project'; projectId: string } {
  const scope = parseScopeFilter(scopeId)
  if (scope.kind === 'group') {
    return { kind: 'group', groupId: scope.groupId }
  }
  if (scope.kind === 'project') {
    return { kind: 'project', projectId: scope.projectId }
  }
  return { kind: 'all' }
}

type NamedUsage = {
  name: string
  iconKey: string | null
  totals: UsageTotals
}

function collectDistribution(tools: readonly ReportToolNode[]): {
  tools: Map<string, NamedUsage>
  models: Map<string, NamedUsage>
} {
  const namedTools = new Map<string, NamedUsage>()
  const models = new Map<string, NamedUsage>()
  for (const tool of tools) {
    mergeNamed(namedTools, tool.toolName, tool.iconKey, tool.usage)
    for (const session of tool.sessions) {
      for (const model of session.models) {
        mergeNamed(models, model.model ?? '未标明模型', null, model.usage)
      }
    }
  }
  return { tools: namedTools, models }
}

function collectNamed(nodes: readonly LedgerTreeNode[]): {
  tools: Map<string, NamedUsage>
  models: Map<string, NamedUsage>
} {
  const tools = new Map<string, NamedUsage>()
  const models = new Map<string, NamedUsage>()
  const walk = (items: readonly LedgerTreeNode[]): void => {
    for (const item of items) {
      if (item.kind === 'tool') {
        mergeNamed(tools, item.name, item.iconKey, item.usage)
      }
      if (item.kind === 'model') {
        mergeNamed(models, item.name, null, item.usage)
      }
      if (item.children !== undefined) {
        walk(item.children)
      }
    }
  }
  walk(nodes)
  return { tools, models }
}

function mergeNamed(bucket: Map<string, NamedUsage>, name: string, iconKey: string | null, usage: ReportUsage): void {
  const next = toTotals(usage)
  const current = bucket.get(name)
  if (current === undefined) {
    bucket.set(name, { name, iconKey, totals: next })
    return
  }
  bucket.set(name, {
    name,
    iconKey: current.iconKey ?? iconKey,
    totals: mergeUsage([current.totals, next]),
  })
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

function byKnownTotal(left: NamedUsage, right: NamedUsage): number {
  return (right.totals.total ?? -1) - (left.totals.total ?? -1)
}

function ratio(part: number | null, whole: number | null): number {
  if (part === null || whole === null || whole <= 0 || part <= 0) {
    return 0
  }
  return Math.min(1, part / whole)
}

function formatToken(value: number | null): string {
  if (value === null) {
    return '—'
  }
  return value.toLocaleString('en-US')
}

function formatDurationValue(totals: UsageTotals | null): string {
  if (totals === null) {
    return '—'
  }
  if (totals.durationUnsupported === true && totals.durationMs === null) {
    return '不适用'
  }
  return formatDurationMs(totals.durationMs)
}

function formatDuration(metric: ReportMetric | null): string {
  if (metric === null) {
    return '—'
  }
  if (metric.state === 'unsupported') {
    return '不适用'
  }
  return formatDurationMs(metricNumber(metric))
}

function formatDurationMs(value: number | null): string {
  if (value === null) {
    return '—'
  }
  return formatDurationHhMmSs(value)
}

function metricNumber(metric: ReportMetric): number | null {
  return metric.state === 'known' ? metric.value : null
}

function monthDay(day: string): string {
  const parts = day.split('-')
  if (parts.length !== 3) {
    return day
  }
  return `${parts[1] ?? day}-${parts[2] ?? ''}`
}

export function smoothCurve(values: readonly (number | null)[]): string | null {
  const points = values.flatMap((value, index) => (value === null ? [] : [{ index, value }]))
  if (points.length === 0) {
    return null
  }
  const width = 920
  const height = 88
  const pad = 10
  const min = Math.min(...points.map((point) => point.value))
  const max = Math.max(...points.map((point) => point.value))
  const span = max - min || 1
  const lastIndex = Math.max(values.length - 1, 1)
  const plot = points.map((point) => ({
    x: values.length <= 1 ? 0 : (point.index / lastIndex) * width,
    y: pad + (1 - (point.value - min) / span) * (height - pad * 2),
  }))
  if (plot.length === 1) {
    const y = plot[0]?.y ?? height / 2
    return `M 0 ${y.toFixed(1)} L ${String(width)} ${y.toFixed(1)}`
  }
  const first = plot[0]
  const last = plot[plot.length - 1]
  if (first === undefined || last === undefined) {
    return null
  }
  let path = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`
  for (let index = 0; index < plot.length - 1; index += 1) {
    const p0 = plot[index - 1] ?? plot[index]
    const p1 = plot[index]
    const p2 = plot[index + 1]
    const p3 = plot[index + 2] ?? p2
    if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined) {
      continue
    }
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    path += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  if (values.length > 1 && last.x < width) {
    path += ` L ${String(width)} ${last.y.toFixed(1)}`
  }
  return path
}
