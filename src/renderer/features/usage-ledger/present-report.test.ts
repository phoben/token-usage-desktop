import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportSessionNode, ReportUsage, UsageReport } from '@shared/contracts/usage-report'
import { ALL_SCOPE, groupFilterId } from './scope-filter'
import { presentDailyLedger, presentReport } from './present-report'

test('the page total keeps unassigned usage out of the project table', () => {
  const ledger = presentReport(sampleReport(), ALL_SCOPE)
  assert.equal(ledger.totalLabel, '当前范围总计（含待归属）')
  assert.equal(ledger.totals?.total, 219)
  assert.equal(ledger.records.some((record) => record.name === '待归属'), false)
  const project = ledger.records[0]?.children?.[0]
  assert.equal(project?.name, '奥芸')
  assert.equal(project?.totals?.total, 110)
})

test('all projects nest group, repository, workspace, tool, and model', () => {
  const ledger = presentReport(sampleReport(), ALL_SCOPE)
  const group = ledger.records[0]
  const project = group?.children?.[0]
  const workspace = project?.children?.[0]
  const tool = workspace?.children?.[0]
  const session = tool?.children?.[0]
  const model = session?.children?.[0]
  assert.equal(ledger.firstColumnTitle, '分组 / 仓库 / 工作区 / 工具 / 会话 / 模型')
  assert.equal(group?.kind, 'group')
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

test('a group view only shows projects that belong to the group', () => {
  const ledger = presentReport(sampleReport(), groupFilterId('default'))
  assert.equal(ledger.records.length, 1)
  assert.equal(ledger.records[0]?.name, '奥芸')
  assert.equal(ledger.totals?.total, 110)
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
    ALL_SCOPE,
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
            sessionCount: 1,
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
                sessionCount: 1,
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
    unassignedWorkspaceCount: 1,
    toolDistribution: [],
    tools: [],
    models: [],
    projectReferences: [],
    groupReferences: [
      {
        groupId: 'default',
        name: '默认分组',
        today: { state: 'known', value: 110 },
        builtIn: true,
      },
    ],
    sidebarLayout: [
      {
        groupId: 'default',
        name: '默认分组',
        today: { state: 'known', value: 110 },
        builtIn: true,
        projects: [{ projectId: 'aoy', name: '奥芸', today: { state: 'known', value: 110 } }],
      },
    ],
    omittedWorkspaces: [],
    allToday: { state: 'known', value: 219 },
    dailyLedger: [],
  dailyTrend: {
      startDay: '2026-11-20',
      endDay: '2026-12-03',
      rangeStartDay: '2026-12-03',
      rangeEndDay: '2026-12-03',
      points: [],
    },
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
    duration: { state: 'known', value: 0 },
  }
}

test('daily ledger presentation nests day tool and model rows', () => {
  const report = sampleReport()
  const dailyReport: typeof report = {
    ...report,
    dailyLedger: [
      {
        day: '2026-12-03',
        projectId: 'aoy',
        projectName: '奥芸',
        toolId: 'codex',
        toolName: 'Codex',
        iconKey: 'codex',
        model: 'gpt-5',
        usage: usage(110),
      },
      {
        day: '2026-12-02',
        projectId: 'aoy',
        projectName: '奥芸',
        toolId: 'codex',
        toolName: 'Codex',
        iconKey: 'codex',
        model: 'gpt-5',
        usage: usage(50),
      },
    ],
  }
  const ledger = presentDailyLedger(dailyReport, 'aoy')
  assert.equal(ledger.ledgerTitle, '按日汇总')
  assert.equal(ledger.firstColumnTitle, '日期 / 工具 / 模型')
  assert.equal(ledger.records[0]?.kind, 'day')
  assert.equal(ledger.records[0]?.name, '2026-12-03')
  assert.equal(ledger.records[0]?.children?.[0]?.kind, 'tool')
})

