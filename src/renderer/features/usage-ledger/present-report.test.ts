import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportUsage, UsageReport } from '@shared/contracts/usage-report'
import { presentReport } from './present-report'

test('the page total keeps unassigned usage out of the project table', () => {
  const ledger = presentReport(sampleReport(), null)
  assert.equal(ledger.totalLabel, '当前范围总计（含待归属）')
  assert.equal(ledger.totals?.total, 219)
  assert.equal(ledger.records.some((record) => record.name === '待归属'), false)
  assert.equal(ledger.records[0]?.name, '奥芸')
  assert.equal(ledger.records[0]?.totals?.total, 110)
})

test('a merged project lists its four directory sources', () => {
  const report = sampleReport()
  const project = report.projectsInScope[0]
  assert.ok(project)
  const ledger = presentReport(
    {
      ...report,
      projectsInScope: [
        {
          ...project,
          directories: [
            { directoryKey: 'dir-main', label: '主目录' },
            { directoryKey: 'dir-wt-a', label: '工作区一' },
            { directoryKey: 'dir-wt-b', label: '工作区二' },
            { directoryKey: 'dir-clone', label: '克隆' },
          ],
        },
      ],
    },
    null,
  )
  assert.equal(ledger.records[0]?.detail, '主目录 · 工作区一 · 工作区二 · 克隆')
})

test('a project view uses the filtered total and expand does not change it', () => {
  const report = { ...sampleReport(), totals: usage(110) }
  const first = presentReport(report, 'aoy')
  const second = presentReport(report, 'aoy')
  assert.equal(first.totalLabel, '当前项目总计')
  assert.equal(first.totals?.total, 110)
  assert.deepEqual(first, second)
  assert.equal(first.records.some((record) => record.kind === 'project'), false)
})

function sampleReport(): UsageReport {
  const project = usage(110)
  const unassigned = usage(109)
  return {
    projectsInScope: [
      {
        projectId: 'aoy',
        projectName: '奥芸',
        usage: project,
        tools: [
          {
            toolId: 'codex',
            toolName: 'Codex',
            iconKey: 'codex',
            usage: project,
            models: [{ model: 'gpt-5', usage: project }],
          },
        ],
      },
    ],
    unassigned: [
      {
        id: 'claude',
        toolId: 'claude-code',
        toolName: 'Claude Code',
        model: 'claude-sonnet',
        usage: unassigned,
      },
    ],
    totals: usage(219),
    unassignedUsage: unassigned,
    unassignedEventCount: 1,
    tools: [],
    models: [],
    projectReferences: [],
    allToday: { state: 'known', value: 219 },
    timeZone: 'Asia/Shanghai',
  }
}

function usage(total: number): ReportUsage {
  return {
    input: { state: 'known', value: total - 10 },
    output: { state: 'known', value: 10 },
    cache: { state: 'known', value: 1 },
    total: { state: 'known', value: total },
  }
}
