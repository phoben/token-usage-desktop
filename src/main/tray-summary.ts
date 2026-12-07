import type { ScanMode } from '../shared/contracts/scan-interval'
import type { ReportMetric } from '../shared/contracts/usage-report'

export type TrayProjectUsage = {
  readonly name: string
  readonly tokens: number
}

export type TrayDurationState = 'known' | 'unknown' | 'unsupported'

export type TraySummary = {
  readonly totalTokens: number | null
  readonly durationMs: number | null
  readonly durationState: TrayDurationState
  readonly projects: readonly TrayProjectUsage[]
}

export const emptyTraySummary: TraySummary = {
  totalTokens: null,
  durationMs: null,
  durationState: 'unknown',
  projects: [],
}

export const trayClickGapMs = 500

export const trayScanMenu: readonly { readonly mode: ScanMode; readonly label: string }[] = [
  { mode: 'live', label: '实时 · 60 秒' },
  { mode: 'standard', label: '标准 · 120 秒' },
  { mode: 'delayed', label: '延迟 · 300 秒' },
]

const tooltipLimit = 127

export function traySummary(input: {
  readonly total: ReportMetric
  readonly duration: ReportMetric
  readonly projects: readonly { readonly name: string; readonly today: ReportMetric }[]
}): TraySummary {
  const ranked = input.projects
    .flatMap((project) => {
      const tokens = metricTokens(project.today)
      if (tokens === null || tokens === 0) {
        return []
      }
      const name = project.name.trim()
      if (name.length === 0) {
        return []
      }
      return [{ name, tokens }]
    })
    .sort((left, right) => right.tokens - left.tokens || left.name.localeCompare(right.name, 'zh-CN'))
    .slice(0, 5)
  const durationMs = input.duration.state === 'known' ? metricTokens(input.duration) : null
  return {
    totalTokens: metricTokens(input.total),
    durationMs,
    durationState: input.duration.state === 'known' && durationMs === null ? 'unknown' : input.duration.state,
    projects: ranked,
  }
}

export function readTraySummary(value: unknown): TraySummary {
  if (typeof value !== 'object' || value === null) {
    throw new Error('今日用量没有读出')
  }
  const record = value as Record<string, unknown>
  const durationState = record.durationState
  if (durationState !== 'known' && durationState !== 'unknown' && durationState !== 'unsupported') {
    throw new Error('今日用量没有读出')
  }
  if (!Array.isArray(record.projects)) {
    throw new Error('今日用量没有读出')
  }
  const projects: TrayProjectUsage[] = []
  for (const item of record.projects) {
    if (projects.length >= 5) {
      break
    }
    if (typeof item !== 'object' || item === null) {
      throw new Error('今日用量没有读出')
    }
    const row = item as Record<string, unknown>
    if (typeof row.name !== 'string' || row.name.trim().length === 0 || typeof row.tokens !== 'number' || !Number.isFinite(row.tokens)) {
      throw new Error('今日用量没有读出')
    }
    projects.push({ name: row.name, tokens: row.tokens })
  }
  return {
    totalTokens: readNullableNumber(record.totalTokens),
    durationMs: readNullableNumber(record.durationMs),
    durationState,
    projects,
  }
}

export function trayTooltip(summary: TraySummary): string {
  const head = `今日总用量 ${formatTokens(summary.totalTokens)}`
  const projects = summary.projects.slice(0, 5).map((project) => ({
    name: Array.from(project.name.trim()),
    amount: formatTokens(project.tokens),
    shortened: false,
  }))
  const textOf = (): string => [head, ...projects.map((project) => `${project.name.join('')} ${project.amount}`)].join('\n')
  while (textOf().length > tooltipLimit && projects.length > 0) {
    let longest = 0
    for (let index = 1; index < projects.length; index += 1) {
      const candidate = projects[index]
      const current = projects[longest]
      if (candidate !== undefined && current !== undefined && candidate.name.length > current.name.length) {
        longest = index
      }
    }
    const project = projects[longest]
    if (project === undefined || project.name.length <= 1) {
      projects.pop()
      continue
    }
    project.name.pop()
    project.shortened = true
  }
  for (const project of projects) {
    if (!project.shortened) {
      continue
    }
    const withMark = `${project.name.join('')}… ${project.amount}`
    const lines = [head, ...projects.map((item) => (item === project ? withMark : `${item.name.join('')} ${item.amount}`))]
    if (lines.join('\n').length <= tooltipLimit) {
      project.name.push('…')
    }
  }
  const text = textOf()
  return text.length > tooltipLimit ? head.slice(0, tooltipLimit) : text
}

export function trayMenuLabels(summary: TraySummary): readonly [string, string, string, string, string] {
  return [
    '打开主窗口',
    `今日总 Tokens 消耗：${formatTokens(summary.totalTokens)}`,
    `今日总耗时：${formatTrayDuration(summary)}`,
    '数据刷新频率',
    '退出',
  ]
}

export function shouldAcceptTrayClick(previousAt: number, now: number): boolean {
  return now - previousAt >= trayClickGapMs
}

export function nextWindowVisibility(visible: boolean, minimized: boolean): 'show' | 'hide' {
  if (visible && !minimized) {
    return 'hide'
  }
  return 'show'
}

function formatTokens(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—'
  }
  if (value > 1_000_000) {
    return `${Number((value / 1_000_000).toFixed(1))}M`
  }
  return value.toLocaleString('zh-CN')
}

function formatTrayDuration(summary: TraySummary): string {
  if (summary.durationState === 'unsupported') {
    return '不适用'
  }
  if (summary.durationState !== 'known' || summary.durationMs === null || !Number.isFinite(summary.durationMs) || summary.durationMs < 0) {
    return '—'
  }
  return `${(summary.durationMs / 3_600_000).toFixed(1)}小时`
}

function metricTokens(metric: ReportMetric): number | null {
  if (metric.state !== 'known' || !Number.isFinite(metric.value)) {
    return null
  }
  return metric.value
}

function readNullableNumber(value: unknown): number | null {
  if (value === null) {
    return null
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('今日用量没有读出')
  }
  return value
}
