import assert from 'node:assert/strict'
import test from 'node:test'
import { presentOverview } from './present-overview'
import type { UsageReport } from '@shared/contracts/usage-report'

const usage = (total: number) => ({
  input: { state: 'known' as const, value: Math.floor(total * 0.6) },
  output: { state: 'known' as const, value: Math.floor(total * 0.4) },
  cache: { state: 'known' as const, value: 100 },
  total: { state: 'known' as const, value: total },
  duration: { state: 'unknown' as const },
})

const base: UsageReport = {
  projectsInScope: [
    {
      projectId: 'a',
      projectName: 'Repo A',
      usage: usage(200),
      tools: [],
      workspaces: [
        {
          directoryKey: 'w1',
          name: 'Main',
          usage: usage(200),
          tools: [
            {
              toolId: 'codex',
              toolName: 'Codex',
              iconKey: 'codex',
              usage: usage(120),
              sessionCount: 0,
              sessions: [],
            },
            {
              toolId: 'claude',
              toolName: 'Claude Code',
              iconKey: 'claude',
              usage: usage(80),
              sessionCount: 0,
              sessions: [],
            },
          ],
        },
      ],
    },
    {
      projectId: 'b',
      projectName: 'Repo B',
      usage: usage(100),
      tools: [],
      workspaces: [
        {
          directoryKey: 'w2',
          name: 'Main',
          usage: usage(100),
          tools: [
            {
              toolId: 'codex',
              toolName: 'Codex',
              iconKey: 'codex',
              usage: usage(100),
              sessionCount: 0,
              sessions: [],
            },
          ],
        },
      ],
    },
  ],
  unassigned: [],
  totals: usage(300),
  unassignedUsage: usage(0),
  unassignedEventCount: 0,
  unassignedWorkspaceCount: 0,
  toolDistribution: [
    {
      toolId: 'codex',
      toolName: 'Codex',
      iconKey: 'codex',
      usage: usage(220),
      sessionCount: 0,
      sessions: [],
    },
    {
      toolId: 'claude',
      toolName: 'Claude Code',
      iconKey: 'claude',
      usage: usage(80),
      sessionCount: 0,
      sessions: [],
    },
  ],
  tools: [
    { toolId: 'codex', displayName: 'Codex', iconKey: 'codex' },
    { toolId: 'claude', displayName: 'Claude Code', iconKey: 'claude' },
  ],
  models: [],
  omittedWorkspaces: [],
  projectReferences: [
    {
      projectId: 'a',
      name: 'Repo A',
      today: { state: 'known', value: 40 },
      remoteUrl: null,
      ownerName: null,
      authorName: null,
      authorEmail: null,
      branchName: null,
      workspaceLabels: [],
      excludedWorkspaceLabels: [],
    },
    {
      projectId: 'b',
      name: 'Repo B',
      today: { state: 'known', value: 10 },
      remoteUrl: null,
      ownerName: null,
      authorName: null,
      authorEmail: null,
      branchName: null,
      workspaceLabels: [],
      excludedWorkspaceLabels: [],
    },
  ],
  groupReferences: [
    { groupId: 'g1', name: '工作', today: { state: 'known', value: 50 }, builtIn: false },
    { groupId: 'g2', name: '实验', today: { state: 'known', value: 0 }, builtIn: false },
  ],
  sidebarLayout: [
    {
      groupId: 'g1',
      name: '工作',
      today: { state: 'known', value: 50 },
      builtIn: false,
      projects: [{ projectId: 'a', name: 'Repo A', today: { state: 'known', value: 40 } }],
    },
    {
      groupId: 'g2',
      name: '实验',
      today: { state: 'known', value: 0 },
      builtIn: false,
      projects: [{ projectId: 'b', name: 'Repo B', today: { state: 'known', value: 10 } }],
    },
  ],
  allToday: { state: 'known', value: 50 },
  dailyLedger: [],
  dailyTrend: {
    startDay: '2026-12-01',
    endDay: '2026-12-03',
    rangeStartDay: '2026-12-01',
    rangeEndDay: '2026-12-03',
    points: [
      {
        day: '2026-12-01',
        total: { state: 'known', value: 50 },
        duration: { state: 'known', value: 3_600_000 },
        tools: [{ key: 'codex', label: 'Codex', iconKey: 'codex', duration: { state: 'known', value: 3_600_000 }, total: { state: 'known', value: 50 } }],
        models: [{ key: 'gpt-5', label: 'gpt-5', iconKey: null, duration: { state: 'unknown' }, total: { state: 'known', value: 50 } }],
      },
      {
        day: '2026-12-02',
        total: { state: 'known', value: 80 },
        duration: { state: 'known', value: 7_200_000 },
        tools: [{ key: 'codex', label: 'Codex', iconKey: 'codex', duration: { state: 'known', value: 7_200_000 }, total: { state: 'known', value: 80 } }],
        models: [{ key: 'gpt-5', label: 'gpt-5', iconKey: null, duration: { state: 'unknown' }, total: { state: 'known', value: 80 } }],
      },
      {
        day: '2026-12-03',
        total: { state: 'known', value: 300 },
        duration: { state: 'unsupported' },
        tools: [
          { key: 'codex', label: 'Codex', iconKey: 'codex', duration: { state: 'unknown' }, total: { state: 'known', value: 200 } },
          { key: 'claude-code', label: 'Claude Code', iconKey: 'claude', duration: { state: 'unknown' }, total: { state: 'known', value: 100 } },
        ],
        models: [
          { key: 'gpt-5', label: 'gpt-5', iconKey: null, duration: { state: 'unknown' }, total: { state: 'known', value: 200 } },
          { key: 'claude-3', label: 'claude-3', iconKey: null, duration: { state: 'unknown' }, total: { state: 'known', value: 100 } },
        ],
      },
    ],
  },
  timeZone: 'Asia/Shanghai',
}

test('presentOverview ranks projects and merges tools', () => {
  const view = presentOverview(base)
  assert.equal(view.totals?.total, 300)
  assert.equal(view.projects[0]?.id, 'a')
  assert.ok((view.projects[0]?.share ?? 0) > (view.projects[1]?.share ?? 0))
  assert.equal(view.tools.length, 2)
  assert.equal(view.tools[0]?.id, 'codex')
  assert.equal(view.groups.length, 2)
  assert.equal(view.todayLeaders[0]?.id, 'a')
  assert.equal(view.todayShareOfRange, 50 / 300)
  assert.equal(view.trend.points.length, 3)
  assert.equal(view.trend.peak, 300)
  assert.equal(view.trend.points[2]?.models.length, 2)
  assert.equal(view.trend.points[2]?.tools[0]?.label, 'Codex')
  assert.equal(view.trend.points[0]?.durationMs, 3_600_000)
  assert.equal(view.trend.points[2]?.durationUnsupported, true)
  assert.equal(view.rangeHasKnownUsage, true)
})

test('presentOverview marks an empty in-range day when trend keeps history', () => {
  const view = presentOverview({
    ...base,
    totals: {
      input: { state: 'unknown' },
      output: { state: 'unknown' },
      cache: { state: 'unknown' },
      total: { state: 'unknown' },
      duration: { state: 'unknown' },
    },
    projectsInScope: [],
    toolDistribution: [],
    allToday: { state: 'unknown' },
    dailyLedger: [],
  dailyTrend: {
      startDay: '2026-11-22',
      endDay: '2026-12-05',
      rangeStartDay: '2026-12-05',
      rangeEndDay: '2026-12-05',
      points: [
        {
          day: '2026-12-04',
          total: { state: 'known', value: 120 },
          duration: { state: 'unknown' },
          tools: [{ key: 'codex', label: 'Codex', iconKey: 'codex', duration: { state: 'unknown' }, total: { state: 'known', value: 120 } }],
          models: [],
        },
        {
          day: '2026-12-05',
          total: { state: 'unknown' },
          duration: { state: 'unknown' },
          tools: [],
          models: [],
        },
      ],
    },
  })
  assert.equal(view.rangeHasKnownUsage, false)
  assert.equal(view.latestKnownTrendDay, '2026-12-04')
})
