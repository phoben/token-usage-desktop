import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportSessionNode, ReportUsage, UsageReport } from '@shared/contracts/usage-report'
import { presentReport } from './present-report'

test('the page total keeps unassigned usage out of the project table', () => {
  const ledger = presentReport(sampleReport(), null)
  assert.equal(ledger.totalLabel, '当前范围总计（含待归属）')
  assert.equal(ledger.totals?.total, 219)
  assert.equal(ledger.records.some((record) => record.name === '待归属'), false)
  assert.equal(ledger.records[0]?.name, '奥芸')
  assert.equal(ledger.records[0]?.totals?.total, 110)
})

test('all projects nest repository, workspace, tool, and model', () => {
  const ledger = presentReport(sampleReport(), null)
  const project = ledger.records[0]
  const workspace = project?.children?.[0]
  const tool = workspace?.children?.[0]
  const session = tool?.children?.[0]
  const model = session?.children?.[0]
  assert.equal(ledger.firstColumnTitle, '仓库 / 工作区 / 工具 / 会话 / 模型')
  assert.equal(project?.kind, 'project')
  assert.equal(project?.detail, null)
  assert.equal(workspace?.kind, 'workspace')
  assert.equal(workspace?.name, 'main')
  assert.equal(tool?.kind, 'tool')
  assert.equal(tool?.name, 'Codex')
  assert.equal(session?.kind, 'session')
  assert.equal(session?.name, '2026-12-03 09:00:00')
  assert.equal(model?.kind, 'model')
  assert.equal(model?.name, 'gpt-5')
})

test('a repository page nests workspace, tool, and model', () => {
  const ledger = presentReport(sampleReport(), 'aoy')
  const workspace = ledger.records[0]
  assert.equal(ledger.firstColumnTitle, '工作区 / 工具 / 会话 / 模型')
  assert.equal(workspace?.kind, 'workspace')
  assert.equal(workspace?.name, 'main')
  assert.equal(workspace?.children?.[0]?.kind, 'tool')
  assert.equal(workspace?.children?.[0]?.children?.[0]?.kind, 'session')
  assert.equal(workspace?.children?.[0]?.children?.[0]?.children?.[0]?.kind, 'model')
  assert.equal(ledger.records.some((record) => record.kind === 'project'), false)
})

test('a project view uses the filtered total and expand does not change it', () => {
  const report = sampleReport()
  const first = presentReport(report, 'aoy')
  const second = presentReport(report, 'aoy')
  assert.equal(first.totalLabel, '当前项目总计')
  assert.equal(first.totals?.total, 110)
  assert.equal(report.totals.total.state === 'known' ? report.totals.total.value : null, 219)
  assert.deepEqual(first, second)
  assert.equal(first.records.some((record) => record.kind === 'project'), false)
  assert.equal(first.exclusionNote, null)
})

test('the total names directories removed by exclusion', () => {
  const ledger = presentReport(
    {
      ...sampleReport(),
      omittedWorkspaces: [
        { label: 'D:/work/bots/super-2', excludedBy: 'D:/work/bots' },
        { label: 'D:/work/bots/super-3', excludedBy: 'D:/work/bots' },
      ],
    },
    null,
  )
  assert.equal(ledger.totalLabel, '当前范围总计（含待归属，不含已排除工作区）')
  assert.equal(ledger.exclusionNote, '合计不含 D:/work/bots 下的 2 个工作区。')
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
            sessions: [sessionNode(project)],
          },
        ],
        workspaces: [
          {
            directoryKey: 'dir-main',
            name: 'main',
            usage: project,
            tools: [
              {
                toolId: 'codex',
                toolName: 'Codex',
                iconKey: 'codex',
                usage: project,
                sessions: [sessionNode(project)],
              },
            ],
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
        workspaceName: '主目录',
        workspacePath: null,
        sessionLabel: '2026-12-03 09:00:00',
        occurredAt: '2026-12-03T01:00:00.000Z',
        statDay: '2026-12-03',
        hidden: false,
        usage: unassigned,
      },
    ],
    totals: usage(219),
    unassignedUsage: unassigned,
    unassignedEventCount: 1,
    tools: [],
    models: [],
    projectReferences: [],
    omittedWorkspaces: [],
    allToday: { state: 'known', value: 219 },
    timeZone: 'Asia/Shanghai',
  }
}

function sessionNode(total: ReportUsage): ReportSessionNode {
  return {
    sessionKey: 'sample-session',
    startedAt: '2026-12-03T01:00:00.000Z',
    timeLabel: '2026-12-03 09:00:00',
    label: '2026-12-03 09:00:00',
    usage: total,
    models: [{ model: 'gpt-5', usage: total }],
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
