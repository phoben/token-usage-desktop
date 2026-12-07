import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportMetric, ReportUsage, UsageReport } from '@shared/contracts/usage-report'
import { presentSharePoster, smoothCurve } from './present-share'
import { sharePosterSvg } from './share-poster-svg'

test('a single day poster has a curve and no daily table', () => {
  const poster = presentSharePoster({
    report: sampleReport(),
    scopeId: 'aoy',
    title: '奥芸',
    startDay: '2026-12-03',
    endDay: '2026-12-03',
  })
  assert.equal(poster.showDaily, false)
  assert.equal(poster.days.length, 0)
  assert.equal(poster.total, '110')
  assert.equal(poster.tools[0]?.name, 'Codex')
  assert.equal(poster.models[0]?.name, 'gpt-5')
  assert.equal(poster.curve?.includes('C'), false)
  assert.match(poster.curve ?? '', /^M /)
})

test('a date range poster lists each day and draws a curve without nodes', () => {
  const poster = presentSharePoster({
    report: sampleReport(),
    scopeId: 'aoy',
    title: '奥芸',
    startDay: '2026-12-02',
    endDay: '2026-12-04',
  })
  assert.equal(poster.showDaily, true)
  assert.deepEqual(
    poster.days.map((day) => day.label),
    ['12-02', '12-03', '12-04'],
  )
  assert.equal(poster.days[1]?.usage, '80')
  assert.equal(poster.days[0]?.usage, '—')
  assert.equal(poster.curve?.includes('C'), true)
  const svg = sharePosterSvg(poster).markup
  assert.match(svg, /按日/)
  assert.equal(svg.includes('<circle'), true)
  assert.equal(svg.includes('stroke-width="6"'), true)
})

test('smoothCurve skips unknown days and does not emit point markers', () => {
  const curve = smoothCurve([null, 2, null, 5])
  assert.equal(curve?.includes('C'), true)
  assert.equal(curve?.includes('circle'), false)
})

test('poster metrics use natural text sizing without stretching', () => {
  const poster = presentSharePoster({
    report: sampleReport(),
    scopeId: 'aoy',
    title: '用量概览',
    startDay: '2026-12-03',
    endDay: '2026-12-03',
  })
  const longInput = { key: 'input' as const, label: '输入 Token', value: '8,660,656,431' }
  const svg = sharePosterSvg({ ...poster, metrics: [longInput, ...poster.metrics.slice(1)] }).markup
  assert.equal(svg.includes('lengthAdjust'), false)
  assert.equal(svg.includes('textLength'), false)
  assert.match(svg, /font-size="12"[^>]*>输入 Token</)
  assert.match(svg, /font-size="12"[^>]*>8,660,656,431</)
})

function sampleReport(): UsageReport {
  const project = usage(110, 4_000)
  return {
    projectsInScope: [
      {
        projectId: 'aoy',
        projectName: '奥芸',
        usage: project,
        tools: [tool(project)],
        workspaces: [
          {
            directoryKey: 'dir-main',
            name: 'main',
            usage: project,
            tools: [tool(project)],
          },
        ],
      },
    ],
    unassigned: [],
    totals: project,
    unassignedUsage: usage(0, 0),
    unassignedEventCount: 0,
    unassignedWorkspaceCount: 0,
    toolDistribution: [],
    tools: [],
    models: [],
    projectReferences: [],
    groupReferences: [],
    sidebarLayout: [],
    omittedWorkspaces: [],
    allToday: known(110),
    dailyLedger: [],
    dailyTrend: {
      startDay: '2026-12-02',
      endDay: '2026-12-04',
      rangeStartDay: '2026-12-02',
      rangeEndDay: '2026-12-04',
      points: [
        {
          day: '2026-12-03',
          total: known(80),
          duration: known(2_000),
          tools: [],
          models: [],
        },
        {
          day: '2026-12-04',
          total: known(30),
          duration: known(1_000),
          tools: [],
          models: [],
        },
      ],
    },
    timeZone: 'Asia/Shanghai',
  }
}

function tool(total: ReportUsage) {
  return {
    toolId: 'codex',
    toolName: 'Codex',
    iconKey: 'codex',
    usage: total,
    sessionCount: 1,
    sessions: [
      {
        sessionKey: 'sample-session',
        startedAt: '2026-12-03T01:00:00.000Z',
        timeLabel: '2026-12-03 09:00:00',
        label: '2026-12-03 09:00:00',
        usage: total,
        models: [{ model: 'gpt-5', usage: total }],
      },
    ],
  }
}

function usage(total: number, duration: number): ReportUsage {
  return {
    input: known(total),
    output: known(0),
    cache: known(0),
    total: known(total),
    duration: known(duration),
  }
}

function known(value: number): ReportMetric {
  return { state: 'known', value }
}

