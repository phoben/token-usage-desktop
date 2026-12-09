import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { ReportQuery } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { flattenLedgerTree, buildLedgerTree, ledgerScopeFromQuery } from '../../../shared/ledger-tree'
import { known, unknownMetric } from './metric'
import { createHash } from 'node:crypto'
import { buildExportFileName, buildWorkbookSnapshot, snapshotBytes } from './export-snapshot'
import { readXlsxSheets, sheetValue } from './read-xlsx-cells'
import { workbookBytes } from './write-workbook'
import { codexEvent } from './examples'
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

test('the snapshot matches the ledger tree for the filtered report and an old file stays byte-for-byte', async () => {
  const codex = projectEvent('codex-response-1', 'aoy', '样本项目')
  const claude = unassignedEvent()
  const open = buildUsageReport([codex, claude], query, tools)
  const snapshot = buildWorkbookSnapshot(open, query, '2026-12-03T08:00:00.000Z')
  const ledgerRows = flattenLedgerTree(buildLedgerTree(open, ledgerScopeFromQuery(query)))
  assert.equal(snapshot.summary.projectId, null)
  assert.equal(snapshot.summary.timeZone, 'Asia/Shanghai')
  assert.equal(metricValue(snapshot.summary.totals.total), metricValue(open.totals.total))
  assert.equal(snapshot.summary.unassignedCount, 1)
  assert.equal(metricValue(snapshot.summary.unassignedUsage.total), metricValue(open.unassignedUsage.total))
  const expectedDetailRows = ledgerRows.filter((row) => row.kind !== 'group')
  assert.equal(snapshot.details.length, expectedDetailRows.length)
  assert.deepEqual(
    snapshot.details.map((row) => `${row.kind}:${row.name}`),
    expectedDetailRows.map((row) => `${row.kind}:${row.name}`),
  )
  assert.equal(snapshot.details.some((row) => row.kind === 'group'), false)
  assert.equal(snapshot.details.some((row) => row.name === '待归属'), false)
  assert.equal(snapshot.summary.title, '全部')
  assert.equal(snapshot.summary.detailColumnTitle, '仓库 / 工作区 / 工具 / 会话 / 模型')

  const filteredQuery = { ...query, model: 'gpt-5' }
  const filtered = buildUsageReport([codex, claude], filteredQuery, tools)
  const filteredSnapshot = buildWorkbookSnapshot(filtered, filteredQuery, '2026-12-03T08:00:00.000Z')
  assert.equal(filteredSnapshot.summary.model, 'gpt-5')
  assert.equal(metricValue(filteredSnapshot.summary.totals.total), metricValue(filtered.totals.total))
  assert.ok(filteredSnapshot.details.some((row) => row.kind === 'model' && row.name === 'gpt-5'))

  const directory = mkdtempSync(path.join(tmpdir(), 'ledger-export-'))
  const file = path.join(directory, 'range.snapshot')
  const first = snapshotBytes(snapshot)
  writeFileSync(file, first)
  const corrected = buildUsageReport([codex, { ...claude, projectId: 'aoy', projectName: '样本项目' }], query, tools)
  const correctedBytes = snapshotBytes(buildWorkbookSnapshot(corrected, query, '2026-12-03T09:00:00.000Z'))
  assert.equal(correctedBytes.equals(first), false)
  assert.equal(readFileSync(file).equals(first), true)
  assert.equal(corrected.unassignedEventCount, 0)

  const workbook = await workbookBytes(snapshot)
  const sheets = readXlsxSheets(workbook)
  assert.equal(sheetValue(sheets, '汇总', '模型'), '全部')
  const filteredWorkbook = await workbookBytes(filteredSnapshot)
  const filteredSheets = readXlsxSheets(filteredWorkbook)
  assert.equal(sheetValue(filteredSheets, '汇总', '模型'), 'gpt-5')
  assert.equal(sheetValue(sheets, '汇总', '总量'), metricValue(open.totals.total))
  assert.deepEqual(
    sheets.find((item) => item.name === '明细')?.rows.slice(1).map((row) => `${row[0]}/${row[1]}`),
    expectedDetailRows.map(
      (row) =>
        `${row.kind === 'project' ? '仓库' : row.kind === 'workspace' ? '工作区' : row.kind === 'tool' ? '工具' : row.kind === 'session' ? '会话' : '模型'}/${row.name}`,
    ),
  )
  assert.equal(sheets.find((item) => item.name === '汇总')?.rows[0]?.[0], '全部')
  const workbookFile = path.join(directory, 'range.xlsx')
  writeFileSync(workbookFile, workbook)
  const workbookHash = createHash('sha256').update(workbook).digest('hex')
  const correctedWorkbook = await workbookBytes(buildWorkbookSnapshot(corrected, query, '2026-12-03T09:00:00.000Z'))
  assert.equal(createHash('sha256').update(correctedWorkbook).digest('hex') === workbookHash, false)
  assert.equal(createHash('sha256').update(readFileSync(workbookFile)).digest('hex'), workbookHash)
  const correctedSheets = readXlsxSheets(correctedWorkbook)
  assert.equal(sheetValue(correctedSheets, '汇总', '待归属条数'), 0)
})

test('a group scope label and totals follow the member filter', () => {
  const codex = projectEvent('codex-response-1', 'aoy', '样本项目')
  const other = projectEvent('codex-response-2', 'demo', '其他项目')
  const groupQuery = { ...query, groupId: 'default', projectId: null }
  const scoped = buildUsageReport([codex, other], groupQuery, tools, { groupMemberIds: new Set(['aoy']) })
  const snapshot = buildWorkbookSnapshot(scoped, groupQuery, '2026-12-03T08:00:00.000Z')
  assert.equal(snapshot.summary.scopeLabel, 'default')
  assert.equal(snapshot.summary.groupId, 'default')
  assert.equal(metricValue(snapshot.summary.totals.total), metricValue(scoped.totals.total))
  assert.ok(snapshot.details.some((row) => row.kind === 'project' && row.name === '样本项目'))
  assert.equal(snapshot.details.some((row) => row.name === '其他项目'), false)
})

test('a third tool stays in the project detail and unknown usage is not written as zero', async () => {
  const registered = [
    ...tools,
    { toolId: 'fixture-tool', displayName: 'Fixture Tool', iconKey: 'fixture-tool', platforms: ['win32'], durationCapability: 'unsupported' as const },
  ]
  const report = buildUsageReport([thirdToolEvent()], query, registered)
  const snapshot = buildWorkbookSnapshot(report, query, '2026-12-03T08:00:00.000Z')
  assert.ok(snapshot.details.some((row) => row.kind === 'tool' && row.name === 'Fixture Tool'))
  const sheets = readXlsxSheets(new Uint8Array(await workbookBytes(snapshot)))
  const detail = sheets.find((item) => item.name === '明细')
  const toolRow = detail?.rows.find((row) => row[1] === 'Fixture Tool')
  assert.deepEqual(toolRow, ['工具', 'Fixture Tool', '1 个会话', '未知', '未知', '未知', '不适用', '未知'])
  assert.equal(detail?.rows.some((row) => row.includes(0) || row.includes('0')), false)
})

function projectEvent(eventKey: string, projectId: string, projectName: string): ReportEvent {
  return {
    event: { ...codexEvent, eventKey, usage: { ...codexEvent.usage } },
    projectId,
    projectName,
  }
}

function thirdToolEvent(): ReportEvent {
  return {
    event: {
      toolId: 'fixture-tool',
      sourceId: 'fixture-readable',
      eventKey: 'fixture-today',
      occurredAt: '2026-12-03T01:00:00.000Z',
      model: 'fixture-model',
      revision: 1,
      usage: {
        uncachedInput: known(5),
        cacheRead: unknownMetric,
        cacheWrite: unknownMetric,
        output: unknownMetric,
      },
    },
    projectId: 'sample-project',
    projectName: '样本项目',
  }
}

function unassignedEvent(): ReportEvent {
  return {
    event: {
      toolId: 'claude-code',
      sourceId: 'claude-local',
      eventKey: 'claude-request-1',
      occurredAt: '2026-12-03T03:00:00.000Z',
      model: 'claude-sonnet',
      revision: 2,
      usage: {
        uncachedInput: known(10),
        cacheRead: known(70),
        cacheWrite: known(20),
        output: known(9),
      },
    },
    projectId: null,
    projectName: null,
  }
}

function metricValue(metric: { state: string; value?: number }): number {
  assert.equal(metric.state, 'known')
  return metric.value ?? 0
}

test('export file name uses scope label and date range', () => {
  assert.equal(buildExportFileName('全部', '2026-12-08', '2026-12-08'), '全部-2026-12-08.xlsx')
  assert.equal(buildExportFileName('内部', '2026-12-01', '2026-12-08'), '内部-2026-12-01_2026-12-08.xlsx')
  assert.equal(buildExportFileName('phoben/aoy-erp', '2026-12-03', '2026-12-03'), 'phoben-aoy-erp-2026-12-03.xlsx')
})

test('multi-day export includes a daily sheet nested as day then project', async () => {
  const codex = projectEvent('codex-response-1', 'aoy', '样本项目')
  const nextDay = {
    ...codex,
    event: { ...codex.event, eventKey: 'codex-response-2', occurredAt: '2026-12-04T01:00:00.000Z' },
  }
  const other = projectEvent('codex-response-3', 'beta', '另一仓库')
  const multiQuery = { ...query, startDay: '2026-12-03', endDay: '2026-12-04' }
  const report = buildUsageReport([codex, nextDay, other], multiQuery, tools)
  assert.ok(report.dailyLedger.length > 0)
  const snapshot = buildWorkbookSnapshot(report, multiQuery, '2026-12-04T08:00:00.000Z')
  assert.ok(snapshot.dailyDetails.length > 0)
  assert.equal(snapshot.summary.dailyColumnTitle, '日期 / 仓库')
  assert.deepEqual(
    [...new Set(snapshot.dailyDetails.map((row) => row.kind))],
    ['day', 'project'],
  )
  assert.ok(snapshot.dailyDetails.some((row) => row.kind === 'day' && row.depth === 0 && row.day === '2026-12-04'))
  assert.ok(
    snapshot.dailyDetails.some(
      (row) => row.kind === 'project' && row.depth === 1 && row.name === '样本项目' && row.day === '2026-12-04',
    ),
  )
  assert.equal(
    snapshot.dailyDetails.some((row) => row.kind === 'tool'),
    false,
  )
  const projectScoped = buildWorkbookSnapshot(
    buildUsageReport([codex, nextDay], { ...multiQuery, projectId: 'aoy' }, tools),
    { ...multiQuery, projectId: 'aoy' },
    '2026-12-04T08:00:00.000Z',
  )
  assert.deepEqual(
    projectScoped.dailyDetails.map((row) => `${row.depth}:${row.kind}:${row.name}`),
    ['0:day:2026-12-04', '1:project:样本项目', '0:day:2026-12-03', '1:project:样本项目'],
  )
  const sheets = readXlsxSheets(new Uint8Array(await workbookBytes(snapshot)))
  assert.ok(sheets.some((sheet) => sheet.name === '按日'))
  const daily = sheets.find((sheet) => sheet.name === '按日')
  assert.deepEqual(daily?.rows[0], ['层级', '名称', '日期', '输入', '输出', '缓存命中', '耗时', '总量'])
  assert.ok(daily?.rows.some((row) => row[0] === '日期' && row[1] === '2026-12-04'))
  assert.ok(daily?.rows.some((row) => row[0] === '仓库' && row[1] === '样本项目'))
  assert.equal(daily?.rows.some((row) => row[0] === '工具'), false)
})

test('summary sheet includes tool accounting notes respecting the active tool filter', async () => {
  const notedTools: readonly ToolDescriptor[] = [
    {
      toolId: 'codex',
      displayName: 'Codex',
      iconKey: 'codex',
      platforms: ['win32'],
      durationCapability: 'recorded-turn',
      accountingNote: 'Codex 口径说明',
    },
    {
      toolId: 'antigravity',
      displayName: 'Antigravity',
      iconKey: 'antigravity',
      platforms: ['win32'],
      durationCapability: 'recorded-turn',
      accountingNote: 'Antigravity 步级推算口径说明',
    },
  ]
  const codex = projectEvent('codex-response-1', 'aoy', '样本项目')
  const report = buildUsageReport([codex], query, notedTools)
  const snapshotAll = buildWorkbookSnapshot(report, query, '2026-12-09T08:00:00.000Z')
  assert.equal(snapshotAll.summary.toolNotes.length, 2)

  const sheetsAll = readXlsxSheets(new Uint8Array(await workbookBytes(snapshotAll)))
  assert.equal(sheetValue(sheetsAll, '汇总', 'Codex'), 'Codex 口径说明')
  assert.equal(sheetValue(sheetsAll, '汇总', 'Antigravity'), 'Antigravity 步级推算口径说明')
  assert.equal(sheetsAll.find((s) => s.name === '汇总')?.rows.some((row) => row[0] === '工具统计口径说明'), true)

  const agyQuery = { ...query, toolId: 'antigravity' }
  const snapshotFiltered = buildWorkbookSnapshot(buildUsageReport([codex], agyQuery, notedTools), agyQuery, '2026-12-09T08:00:00.000Z')
  assert.deepEqual(snapshotFiltered.summary.toolNotes, [
    { toolId: 'antigravity', displayName: 'Antigravity', note: 'Antigravity 步级推算口径说明' },
  ])
  const sheetsFiltered = readXlsxSheets(new Uint8Array(await workbookBytes(snapshotFiltered)))
  assert.equal(sheetValue(sheetsFiltered, '汇总', 'Antigravity'), 'Antigravity 步级推算口径说明')
  assert.equal(sheetValue(sheetsFiltered, '汇总', 'Codex'), null)
})

