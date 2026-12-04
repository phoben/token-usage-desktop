import assert from 'node:assert/strict'
import test from 'node:test'
import { describeReportHeader } from './report-header'
import type { UsageReport } from '@shared/contracts/usage-report'

const base: UsageReport = {
  projectsInScope: [],
  unassigned: [],
  totals: { input: { state: 'unknown' }, output: { state: 'unknown' }, cache: { state: 'unknown' }, total: { state: 'unknown' } },
  unassignedUsage: { input: { state: 'unknown' }, output: { state: 'unknown' }, cache: { state: 'unknown' }, total: { state: 'unknown' } },
  unassignedEventCount: 0,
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
  allToday: { state: 'unknown' },
  timeZone: 'Asia/Shanghai',
}

test('all projects keeps a global title', () => {
  const header = describeReportHeader('all', base)
  assert.equal(header.title, '全部项目')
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