import assert from 'node:assert/strict'
import test from 'node:test'
import { groupFilterId } from './scope-filter'
import { describeReportHeader } from './report-header'
import type { UsageReport } from '@shared/contracts/usage-report'

const base: UsageReport = {
  projectsInScope: [],
  unassigned: [],
  totals: {
    input: { state: 'unknown' },
    output: { state: 'unknown' },
    cache: { state: 'unknown' },
    total: { state: 'unknown' },
    duration: { state: 'unknown' },
  },
  unassignedUsage: {
    input: { state: 'unknown' },
    output: { state: 'unknown' },
    cache: { state: 'unknown' },
    total: { state: 'unknown' },
    duration: { state: 'unknown' },
  },
  unassignedEventCount: 0,
  unassignedWorkspaceCount: 0,
  toolDistribution: [],
  tools: [],
  models: [],
  omittedWorkspaces: [],
  projectReferences: [
    {
      projectId: 'aoy',
      name: 'phoben/aoy-erp',
      today: { state: 'known', value: 1 },
      remoteUrl: 'https://github.com/phoben/aoy-erp.git',
      ownerName: 'phoben',
      authorName: 'Ada',
      authorEmail: 'ada@example.invalid',
      branchName: 'main',
      workspaceLabels: ['E:/Develop/aoy-erp', 'E:/Develop/orca/workspaces/aoy-erp'],
      excludedWorkspaceLabels: ['E:/Develop/orca/workspaces/aoy-erp'],
    },
  ],
  groupReferences: [
    {
      groupId: 'default',
      name: '默认分组',
      today: { state: 'known', value: 1 },
      builtIn: true,
    },
  ],
  sidebarLayout: [
    {
      groupId: 'default',
      name: '默认分组',
      today: { state: 'known', value: 1 },
      builtIn: true,
      projects: [{ projectId: 'aoy', name: 'phoben/aoy-erp', today: { state: 'known', value: 1 } }],
    },
  ],
  allToday: { state: 'unknown' },
  dailyLedger: [],
  dailyTrend: {
    startDay: '2026-12-03',
    endDay: '2026-12-03',
    rangeStartDay: '2026-12-03',
    rangeEndDay: '2026-12-03',
    points: [{ day: '2026-12-03', total: { state: 'unknown' }, duration: { state: 'unknown' }, tools: [], models: [] }],
  },
  timeZone: 'Asia/Shanghai',
}

test('overview keeps a dashboard title', () => {
  const header = describeReportHeader('all', base)
  assert.equal(header.title, '用量概览')
  assert.match(header.subtitle, /1 个仓库/)
  assert.deepEqual(header.workspacePaths, [])
})

test('a group scope names the group and member count', () => {
  const header = describeReportHeader(groupFilterId('default'), base)
  assert.equal(header.title, '默认分组')
  assert.match(header.subtitle, /1 个仓库/)
  assert.deepEqual(header.workspacePaths, [])
})

test('one project keeps repo metadata in the subtitle and lists absolute paths apart', () => {
  const header = describeReportHeader('aoy', base)
  assert.equal(header.title, 'phoben/aoy-erp')
  assert.equal(header.subtitle.includes('E:/Develop/aoy-erp'), false)
  assert.deepEqual(header.workspacePaths, [
    { path: 'E:/Develop/aoy-erp', excluded: false },
    { path: 'E:/Develop/orca/workspaces/aoy-erp', excluded: true },
  ])
  assert.match(header.subtitle, /github\.com\/phoben\/aoy-erp/)
  assert.match(header.subtitle, /Ada/)
})

test('one group keeps member count in the subtitle', () => {
  const header = describeReportHeader('group:default', base)
  assert.equal(header.title, '默认分组')
  assert.match(header.subtitle, /1 个仓库/)
  assert.deepEqual(header.workspacePaths, [])
})