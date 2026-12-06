import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportQuery } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { claudeFinal, codexEvent } from './examples'
import { known, unknownMetric, type Metric } from './metric'
import { eventIdentity } from './event'
import type { ProjectCatalogEntry } from './assignment-store'
import { buildUsageReport, type ReportEvent } from './report'

const tools: readonly ToolDescriptor[] = [
  { toolId: 'codex', displayName: 'Codex', iconKey: 'codex', platforms: ['win32'], durationCapability: 'recorded-turn' },
  { toolId: 'claude-code', displayName: 'Claude Code', iconKey: 'claude', platforms: ['win32'], durationCapability: 'recorded-turn' },
]

const query: ReportQuery = {
  projectId: null,
  groupId: null,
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
  assert.equal(report.unassignedWorkspaceCount, 1)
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

test('a group scope only includes member projects and rejects mixed project filter', () => {
  const other: ReportEvent = {
    ...attributedCodex(),
    projectId: 'demo',
    projectName: 'demo/repo',
    event: { ...attributedCodex().event, eventKey: 'demo-call' },
  }
  const groupQuery = { ...query, groupId: 'default', projectId: null }
  const report = buildUsageReport([attributedCodex(), other, unassignedClaude()], groupQuery, tools, {
    groupMemberIds: new Set(['aoy']),
  })
  assert.equal(report.projectsInScope.length, 1)
  assert.equal(report.projectsInScope[0]?.projectId, 'aoy')
  assert.equal(metricValue(report.totals.total), 110)
  assert.throws(
    () => buildUsageReport([attributedCodex()], { ...query, groupId: 'default', projectId: 'aoy' }, tools),
    /不可同时筛选/,
  )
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

test('an excluded workspace leaves projects, unassigned rows, and totals', () => {
  const hidden = {
    ...attributedCodex(),
    directory: { directoryKey: 'bots', label: 'D:/work/bots/super-2' },
  }
  const visible = unassignedClaude()
  const report = buildUsageReport([hidden, visible], query, tools, { excludedDirectories: ['D:/work/bots'] })
  assert.equal(report.projectsInScope.length, 0)
  assert.equal(report.unassignedEventCount, 1)
  assert.equal(metricValue(report.totals.total), 109)
  assert.deepEqual(report.omittedWorkspaces, [{ label: 'D:/work/bots/super-2', excludedBy: 'D:/work/bots' }])
})

test('a project catalog keeps an excluded path visible and marks it', () => {
  const hidden = {
    ...attributedCodex(),
    directory: { directoryKey: 'bots', label: 'D:/work/bots/super-2' },
  }
  const visible = {
    ...attributedCodex(),
    event: { ...attributedCodex().event, eventKey: 'visible-call' },
    directory: { directoryKey: 'app', label: 'D:/work/app' },
  }
  const catalog = new Map<string, ProjectCatalogEntry>([
    [
      'aoy',
      {
        remoteUrl: null,
        ownerName: null,
        authorName: null,
        authorEmail: null,
        branchName: null,
        workspaceLabels: ['D:/work/bots/super-2', 'D:/work/app', 'D:/work/bots-other'],
      },
    ],
  ])
  const report = buildUsageReport([hidden, visible], query, tools, {
    excludedDirectories: ['D:/work/bots'],
    projectCatalog: catalog,
  })
  const reference = report.projectReferences.find((item) => item.projectId === 'aoy')
  assert.deepEqual(reference?.workspaceLabels, ['D:/work/bots/super-2', 'D:/work/app', 'D:/work/bots-other'])
  assert.deepEqual(reference?.excludedWorkspaceLabels, ['D:/work/bots/super-2'])
  assert.equal(report.projectsInScope[0]?.workspaces.length, 1)
  assert.equal(report.projectsInScope[0]?.workspaces[0]?.name, 'app')
})

test('an unassigned record shows the folder context instead of the full path', () => {
  const hidden = unassignedClaude()
  const report = buildUsageReport(
    [{ ...hidden, directory: { directoryKey: 'dir', label: 'D:/bots/super-2' } }],
    query,
    tools,
  )
  assert.equal(report.unassigned[0]?.workspaceName, 'super-2')
  assert.equal(report.unassigned[0]?.workspacePath, 'D:/bots/super-2')
})

test('suppressed unassigned records stay out of reminders and visible totals', () => {
  const hidden = unassignedClaude()
  const suppressed = new Set([eventIdentity(hidden.event)])
  const report = buildUsageReport([attributedCodex(), hidden], query, tools, { suppressedUnassignedIds: suppressed })
  assert.equal(report.unassignedEventCount, 0)
  assert.equal(metricValue(report.totals.total), 219)
  assert.equal(report.unassignedUsage.total.state, 'unknown')
  const listed = buildUsageReport([attributedCodex(), hidden], query, tools, {
    suppressedUnassignedIds: suppressed,
    includeHiddenUnassigned: true,
  }).unassigned
  assert.equal(listed.length, 1)
  assert.equal(listed[0]?.hidden, true)
})

test('sessions sit between a tool and its models', () => {
  const first = attributedCodex()
  const second: ReportEvent = {
    ...attributedCodex(),
    event: { ...first.event, eventKey: 'second-call', occurredAt: '2026-12-03T02:00:00.000Z' },
    session: { sessionKey: 'later', startedAt: '2026-12-03T02:00:00.000Z', title: '整理稍后的会话' },
  }
  const early: ReportEvent = {
    ...first,
    session: { sessionKey: 'early', startedAt: '2026-12-03T01:00:00.000Z', title: '' },
  }
  const report = buildUsageReport([early, second], query, tools)
  const sessions = report.projectsInScope[0]?.workspaces[0]?.tools[0]?.sessions
  assert.equal(sessions?.length, 2)
  assert.equal(sessions?.[0]?.label, '整理稍后的会话')
  assert.equal(sessions?.[0]?.timeLabel, '2026-12-03 10:00:00')
  assert.equal(sessions?.[0]?.models[0]?.model, 'gpt-5')
  assert.equal(sessions?.[1]?.label, '2026-12-03 09:00:00')
  assert.equal(metricValue(report.totals.total), 220)
  const missing = buildUsageReport([attributedCodex()], query, tools)
  assert.equal(missing.projectsInScope[0]?.workspaces[0]?.tools[0]?.sessions[0]?.label, '未标明会话')
  const listed = buildUsageReport(
    [{ ...unassignedClaude(), session: { sessionKey: 'one', startedAt: '2026-12-03T01:00:00.000Z', title: '核对未归属会话' } }],
    query,
    tools,
  )
  assert.equal(listed.unassigned[0]?.sessionLabel, '核对未归属会话')
})

test('parent tool duration sums known sessions even when a sibling is unknown', () => {
  const withSession: ReportEvent = {
    ...attributedCodex(),
    directory: { directoryKey: 'dir-main', label: 'main' },
    session: { sessionKey: 'known-session', startedAt: '2026-12-03T01:00:00.000Z', title: '有耗时' },
  }
  const withoutDuration: ReportEvent = {
    ...attributedCodex(),
    event: { ...attributedCodex().event, eventKey: 'codex-response-2', occurredAt: '2026-12-03T03:00:00.000Z' },
    directory: { directoryKey: 'dir-main', label: 'main' },
    session: { sessionKey: 'missing-session', startedAt: '2026-12-03T03:00:00.000Z', title: '缺耗时' },
  }
  const report = buildUsageReport([withSession, withoutDuration], query, tools, {
    turnDurations: [
      {
        toolId: 'codex',
        sourceId: 'codex-local',
        turnKey: 'turn-known',
        sessionKey: 'known-session',
        endedAt: '2026-12-03T02:00:00.000Z',
        model: 'gpt-5',
        revision: 1,
        duration: known(229_000),
      },
      {
        toolId: 'codex',
        sourceId: 'codex-local',
        turnKey: 'turn-missing',
        sessionKey: 'missing-session',
        endedAt: '2026-12-03T03:00:00.000Z',
        model: 'gpt-5',
        revision: 1,
        duration: unknownMetric,
      },
    ],
  })
  const tool = report.projectsInScope[0]?.workspaces[0]?.tools[0]
  const sessions = tool?.sessions
  assert.equal(sessions?.length, 2)
  assert.equal(metricValue(sessions?.find((item) => item.sessionKey === 'known-session')?.usage.duration ?? { state: 'unknown' }), 229_000)
  assert.equal(sessions?.find((item) => item.sessionKey === 'missing-session')?.usage.duration.state, 'unknown')
  assert.equal(metricValue(tool?.usage.duration ?? { state: 'unknown' }), 229_000)
})

test('tool distribution merges attributed and unassigned usage and ignores the tool filter', () => {
  const mixed = buildUsageReport([attributedCodex(), unassignedClaude()], query, tools)
  assert.equal(mixed.toolDistribution.length, 2)
  assert.equal(
    mixed.toolDistribution.map((tool) => tool.toolId).sort().join(','),
    'claude-code,codex',
  )

  const filtered = buildUsageReport([attributedCodex(), unassignedClaude()], { ...query, toolId: 'codex' }, tools)
  assert.equal(filtered.projectsInScope[0]?.tools.length, 1)
  assert.equal(filtered.toolDistribution.length, 2)
})

test('the same events produce the same totals without an expand input', () => {
  const events = [attributedCodex(), unassignedClaude()]
  const first = buildUsageReport(events, query, tools)
  const second = buildUsageReport(events, query, tools)
  assert.deepEqual(first.totals, second.totals)
  assert.deepEqual(first.projectsInScope, second.projectsInScope)
})

test('daily trend keeps single-day views readable with a two-week window', () => {
  const report = buildUsageReport([attributedCodex(), unassignedClaude()], query, tools)
  assert.equal(report.dailyTrend.points.length, 14)
  assert.equal(report.dailyTrend.rangeStartDay, '2026-12-03')
  assert.equal(report.dailyTrend.rangeEndDay, '2026-12-03')
  const today = report.dailyTrend.points.find((point) => point.day === '2026-12-03')
  assert.equal(metricValue(today?.total ?? unknownMetric), 219)
  const before = report.dailyTrend.points.find((point) => point.day === '2026-12-02')
  assert.equal(before?.total.state, 'unknown')
  assert.deepEqual(before?.tools, [])
  assert.deepEqual(before?.models, [])
})

test('daily trend follows the selected multi-day range', () => {
  const range = { ...query, startDay: '2026-11-27', endDay: '2026-12-03' }
  const report = buildUsageReport([attributedCodex()], range, tools)
  assert.equal(report.dailyTrend.points.length, 7)
  assert.equal(report.dailyTrend.startDay, '2026-11-27')
  const peak = report.dailyTrend.points.find((point) => point.day === '2026-12-03')
  assert.equal(metricValue(peak?.total ?? unknownMetric), 110)
})

test('daily trend includes tool and model breakdown per day', () => {
  const report = buildUsageReport([attributedCodex(), unassignedClaude()], query, tools)
  const today = report.dailyTrend.points.find((point) => point.day === '2026-12-03')
  assert.equal(today?.tools.length, 2)
  assert.equal(today?.models.length, 2)
  assert.equal(
    today?.tools
      .map((tool) => tool.key)
      .sort()
      .join(','),
    'claude-code,codex',
  )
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

test('daily trend duration follows each calendar day', () => {
  const day1: ReportEvent = {
    ...attributedCodex(),
    event: { ...attributedCodex().event, occurredAt: '2026-12-01T16:00:00.000Z' },
    session: { sessionKey: 'session-day-1', startedAt: '2026-12-01T16:00:00.000Z', title: '第一天' },
  }
  const day2: ReportEvent = {
    ...attributedCodex(),
    event: { ...attributedCodex().event, eventKey: 'codex-response-day-2', occurredAt: '2026-12-02T16:00:00.000Z' },
    session: { sessionKey: 'session-day-2', startedAt: '2026-12-02T16:00:00.000Z', title: '第二天' },
  }
  const range = { ...query, startDay: '2026-12-02', endDay: '2026-12-03' }
  const report = buildUsageReport([day1, day2], range, tools, {
    turnDurations: [
      {
        toolId: 'codex',
        sourceId: 'codex-local',
        turnKey: 'turn-day-1',
        sessionKey: 'session-day-1',
        endedAt: '2026-12-01T17:00:00.000Z',
        model: 'gpt-5',
        revision: 1,
        duration: known(60_000),
      },
      {
        toolId: 'codex',
        sourceId: 'codex-local',
        turnKey: 'turn-day-2',
        sessionKey: 'session-day-2',
        endedAt: '2026-12-02T17:00:00.000Z',
        model: 'gpt-5',
        revision: 1,
        duration: known(120_000),
      },
    ],
  })
  const first = report.dailyTrend.points.find((point) => point.day === '2026-12-02')
  const second = report.dailyTrend.points.find((point) => point.day === '2026-12-03')
  assert.equal(metricValue(first?.duration ?? unknownMetric), 60_000)
  assert.equal(metricValue(second?.duration ?? unknownMetric), 120_000)
  assert.equal(metricValue(first?.tools[0]?.duration ?? unknownMetric), 60_000)
  assert.equal(metricValue(second?.tools[0]?.duration ?? unknownMetric), 120_000)
})


test('daily ledger buckets by project day tool and model across multi-day ranges', () => {
  const day1 = {
    ...attributedCodex(),
    event: { ...attributedCodex().event, occurredAt: '2026-12-02T01:00:00.000Z', model: 'gpt-5' },
  }
  const day2 = {
    ...attributedCodex(),
    event: { ...attributedCodex().event, eventKey: 'codex-day-3', occurredAt: '2026-12-03T01:00:00.000Z', model: 'gpt-5-mini' },
  }
  const range = { ...query, startDay: '2026-12-02', endDay: '2026-12-03' }
  const single = buildUsageReport([day1], { ...query, startDay: '2026-12-02', endDay: '2026-12-02' }, tools)
  assert.deepEqual(single.dailyLedger, [])
  const report = buildUsageReport([day1, day2, unassignedClaude()], range, tools)
  assert.ok(report.dailyLedger.length >= 3)
  assert.ok(report.dailyLedger.some((entry) => entry.projectId === 'aoy' && entry.day === '2026-12-02'))
  assert.ok(report.dailyLedger.some((entry) => entry.projectName === '待归属'))
})

