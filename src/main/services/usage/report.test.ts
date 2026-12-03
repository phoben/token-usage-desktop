import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportQuery } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { claudeFinal, codexEvent } from './examples'
import { unknownMetric, type Metric } from './metric'
import { buildUsageReport, type ReportEvent } from './report'

const tools: readonly ToolDescriptor[] = [
  { toolId: 'codex', displayName: 'Codex', iconKey: 'codex', platforms: ['win32'] },
  { toolId: 'claude-code', displayName: 'Claude Code', iconKey: 'claude', platforms: ['win32'] },
]

const query: ReportQuery = {
  projectId: null,
  toolId: null,
  model: null,
  startDay: '2026-12-03',
  endDay: '2026-12-03',
  today: '2026-12-03',
  timeZone: 'Asia/Shanghai',
}

test('one instant moves to the neighboring day when the zone changes and is not counted twice', () => {
  const occurredAt = '2026-12-02T16:00:00.000Z'
  const event: ReportEvent = {
    event: {
      ...codexEvent,
      occurredAt,
      usage: {
        uncachedInput: { state: 'known', value: 10 },
        cacheRead: { state: 'known', value: 0 },
        cacheWrite: { state: 'known', value: 0 },
        output: { state: 'known', value: 1 },
      },
    },
    projectId: 'aoy',
    projectName: '奥芸',
  }
  const shanghai = buildUsageReport([event], { ...query, startDay: '2026-12-03', endDay: '2026-12-03', today: '2026-12-03', timeZone: 'Asia/Shanghai' }, tools)
  const utc = buildUsageReport([event], { ...query, startDay: '2026-12-02', endDay: '2026-12-02', today: '2026-12-02', timeZone: 'UTC' }, tools)
  const previousShanghai = buildUsageReport([event], { ...query, startDay: '2026-12-02', endDay: '2026-12-02', today: '2026-12-02', timeZone: 'Asia/Shanghai' }, tools)
  assert.equal(metricValue(shanghai.totals.total), 11)
  assert.equal(shanghai.timeZone, 'Asia/Shanghai')
  assert.equal(metricValue(utc.totals.total), 11)
  assert.equal(utc.timeZone, 'UTC')
  assert.equal(previousShanghai.totals.total.state, 'unknown')
  const span = buildUsageReport([event], { ...query, startDay: '2026-12-02', endDay: '2026-12-03', today: '2026-12-03', timeZone: 'UTC' }, tools)
  assert.equal(metricValue(span.totals.total), 11)
})

test('all projects include unassigned usage and omit it from project rows', () => {
  const report = buildUsageReport([attributedCodex(), unassignedClaude()], query, tools)
  assert.equal(metricValue(report.totals.total), 219)
  assert.equal(report.projectsInScope.length, 1)
  assert.equal(report.projectsInScope[0]?.projectName, '奥芸')
  assert.equal(metricValue(report.projectsInScope[0]?.usage.total ?? unknownMetric), 110)
  assert.equal(report.unassignedEventCount, 1)
  assert.equal(metricValue(report.unassignedUsage.total), 109)
  assert.equal(report.projectsInScope.some((project) => project.projectName === '待归属'), false)
})

test('a selected project excludes unassigned usage', () => {
  const report = buildUsageReport([attributedCodex(), unassignedClaude()], { ...query, projectId: 'aoy' }, tools)
  assert.equal(metricValue(report.totals.total), 110)
  assert.equal(report.projectsInScope.length, 1)
  assert.equal(report.unassignedEventCount, 1)
  assert.equal(metricValue(report.unassignedUsage.total), 109)
})

test('tool and model filters use registry ids and leave unknown usage unknown', () => {
  const partial = attributedCodex()
  const event: ReportEvent = {
    ...partial,
    event: { ...partial.event, usage: { ...partial.event.usage, output: unknownMetric } },
  }
  const report = buildUsageReport([event, unassignedClaude()], { ...query, toolId: 'codex', model: 'gpt-5' }, tools)
  assert.equal(report.totals.total.state, 'unknown')
  assert.equal(report.totals.output.state, 'unknown')
  assert.equal(metricValue(report.totals.input), 100)
  assert.equal(report.unassignedEventCount, 0)
  assert.equal(report.tools.some((tool) => tool.displayName === 'Codex'), true)
  assert.deepEqual(report.models, ['gpt-5'])
})

test('an empty range stays unknown instead of zero', () => {
  const report = buildUsageReport([attributedCodex()], { ...query, startDay: '2026-12-02', endDay: '2026-12-02' }, tools)
  assert.equal(report.totals.total.state, 'unknown')
  assert.equal(report.projectsInScope.length, 0)
  assert.equal(report.unassignedEventCount, 0)
  assert.equal(report.allToday.state, 'known')
})

test('the same events produce the same totals without an expand input', () => {
  const events = [attributedCodex(), unassignedClaude()]
  const first = buildUsageReport(events, query, tools)
  const second = buildUsageReport(events, query, tools)
  assert.deepEqual(first.totals, second.totals)
  assert.deepEqual(first.projectsInScope, second.projectsInScope)
})

function attributedCodex(): ReportEvent {
  return {
    event: { ...codexEvent, usage: { ...codexEvent.usage } },
    projectId: 'aoy',
    projectName: '奥芸',
  }
}

function unassignedClaude(): ReportEvent {
  return {
    event: { ...claudeFinal, usage: { ...claudeFinal.usage } },
    projectId: null,
    projectName: null,
  }
}

function metricValue(metric: Metric): number {
  assert.equal(metric.state, 'known')
  if (metric.state !== 'known') {
    throw new Error('用量不是已知数值')
  }
  return metric.value
}
