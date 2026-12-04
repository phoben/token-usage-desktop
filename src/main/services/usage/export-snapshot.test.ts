import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { ReportQuery } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { known, unknownMetric } from './metric'
import { createHash } from 'node:crypto'
import { buildWorkbookSnapshot, snapshotBytes } from './export-snapshot'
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

test('the snapshot matches the filtered report, including unassigned, and an old file stays byte-for-byte', async () => {
  const codex = projectEvent('codex-response-1', 'aoy', '样本项目')
  const claude = unassignedEvent()
  const open = buildUsageReport([codex, claude], query, tools)
  const snapshot = buildWorkbookSnapshot(open, query, '2026-12-03T08:00:00.000Z')
  assert.equal(snapshot.summary.projectId, null)
  assert.equal(snapshot.summary.timeZone, 'Asia/Shanghai')
  assert.equal(metricValue(snapshot.summary.totals.total), metricValue(open.totals.total))
  assert.equal(snapshot.summary.unassignedCount, 1)
  assert.equal(metricValue(snapshot.summary.unassignedUsage.total), metricValue(open.unassignedUsage.total))
  assert.deepEqual(
    snapshot.details.map((row) => `${row.group}/${row.tool}`),
    ['样本项目/Codex', '待归属/Claude Code'],
  )
  assert.equal(snapshot.details.some((row) => row.group === '待归属' && row.tool === 'Claude Code'), true)

  const filteredQuery = { ...query, model: 'gpt-5' }
  const filtered = buildUsageReport([codex, claude], filteredQuery, tools)
  const filteredSnapshot = buildWorkbookSnapshot(filtered, filteredQuery, '2026-12-03T08:00:00.000Z')
  assert.equal(filteredSnapshot.summary.model, 'gpt-5')
  assert.equal(metricValue(filteredSnapshot.summary.totals.total), metricValue(filtered.totals.total))
  assert.deepEqual(
    filteredSnapshot.details.map((row) => row.group),
    ['样本项目'],
  )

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
  assert.deepEqual(
    filteredSheets.find((item) => item.name === '明细')?.rows.slice(1).map((row) => row[0]),
    ['样本项目'],
  )
  assert.equal(sheetValue(sheets, '汇总', '总量'), metricValue(open.totals.total))
  assert.deepEqual(
    sheets.find((item) => item.name === '明细')?.rows.slice(1).map((row) => `${row[0]}/${row[1]}`),
    ['样本项目/Codex', '待归属/Claude Code'],
  )
  const workbookFile = path.join(directory, 'range.xlsx')
  writeFileSync(workbookFile, workbook)
  const workbookHash = createHash('sha256').update(workbook).digest('hex')
  const correctedWorkbook = await workbookBytes(buildWorkbookSnapshot(corrected, query, '2026-12-03T09:00:00.000Z'))
  assert.equal(createHash('sha256').update(correctedWorkbook).digest('hex') === workbookHash, false)
  assert.equal(createHash('sha256').update(readFileSync(workbookFile)).digest('hex'), workbookHash)
  const correctedSheets = readXlsxSheets(correctedWorkbook)
  assert.equal(sheetValue(correctedSheets, '汇总', '待归属条数'), 0)
  assert.deepEqual(
    correctedSheets.find((item) => item.name === '明细')?.rows.slice(1).map((row) => row[0]),
    ['样本项目', '样本项目'],
  )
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
  assert.deepEqual(
    snapshot.details.map((row) => row.group),
    ['样本项目'],
  )
})

test('a third tool stays in the project detail and unknown usage is not written as zero', async () => {
  const registered = [
    ...tools,
    { toolId: 'fixture-tool', displayName: 'Fixture Tool', iconKey: 'fixture-tool', platforms: ['win32'], durationCapability: 'unsupported' as const },
  ]
  const report = buildUsageReport([thirdToolEvent()], query, registered)
  const snapshot = buildWorkbookSnapshot(report, query, '2026-12-03T08:00:00.000Z')
  assert.deepEqual(
    snapshot.details.map((row) => `${row.group}/${row.tool}`),
    ['样本项目/Fixture Tool'],
  )
  const sheets = readXlsxSheets(new Uint8Array(await workbookBytes(snapshot)))
  const detail = sheets.find((item) => item.name === '明细')
  assert.deepEqual(detail?.rows[1], ['样本项目', 'Fixture Tool', '未知', '未知', '未知', '不适用', '未知'])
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
