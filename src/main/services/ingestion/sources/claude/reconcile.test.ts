import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { account } from '../../../usage/account'
import { createMemoryEventStore } from '../../../usage/memory-store'
import { metricValue } from '../../../usage/metric'
import { buildUsageReport } from '../../../usage/report'
import { buildWorkbookSnapshot } from '../../../usage/export-snapshot'
import { readXlsxSheets, sheetValue } from '../../../usage/read-xlsx-cells'
import { workbookBytes } from '../../../usage/write-workbook'
import { ingest } from '../../ingest'
import { createClaudeAdapter } from './adapter'

const fixturePath = 'tests/fixtures/claude/sanitized-usage.jsonl'
const fixtureHash = '2328f83d6d7abb6e67cb887bc7c4653a4b7ed223775776401d8a3cc57097b80f'

test('the sanitized Claude sample reconciles once and the workbook reads the same integers', async () => {
  const fixture = readFileSync(fixturePath)
  assert.equal(createHash('sha256').update(fixture).digest('hex'), fixtureHash)
  const fixtureText = fixture.toString('utf8')
  assert.equal(fixtureText.includes('C:/'), false)
  assert.equal(fixtureText.includes('Users'), false)

  const home = mkdtempSync(path.join(tmpdir(), 'claude-reconcile-'))
  mkdirSync(path.join(home, 'projects', 'sample'), { recursive: true })
  copyFileSync(fixturePath, path.join(home, 'projects', 'sample', 'session.jsonl'))
  const adapter = createClaudeAdapter(home)
  const store = createMemoryEventStore()
  const first = ingest([adapter], store)
  const second = ingest([adapter], store)
  assert.equal(first[0]?.discovery.readability, 'readable')
  assert.equal(first[0]?.apply?.inserted, 1)
  assert.equal(second[0]?.apply?.inserted, 0)
  assert.equal(second[0]?.apply?.replaced, 0)
  assert.equal(store.events().length, 1)

  const event = store.events()[0]
  assert.ok(event !== undefined)
  assert.equal(event.toolId, 'claude-code')
  assert.equal(event.revision, 2)
  assert.equal(metricValue(event.usage.uncachedInput), 17084)
  assert.equal(metricValue(event.usage.cacheRead), 0)
  assert.equal(metricValue(event.usage.cacheWrite), 0)
  assert.equal(metricValue(event.usage.output), 3)
  const booked = account(event.usage)
  assert.equal(metricValue(booked.input), 17084)
  assert.equal(metricValue(booked.cache), 0)
  assert.equal(metricValue(booked.output), 3)
  assert.equal(metricValue(booked.total), 17087)
  const serialized = JSON.stringify(store.events())
  assert.equal(serialized.includes('b9-test-message-1'), false)
  assert.equal(serialized.includes('b9-test-session'), false)

  const query = {
    projectId: null,
      groupId: null,
    toolId: 'claude-code',
    model: null,
    startDay: '2026-01-01',
    endDay: '2026-01-01',
    today: '2026-01-01',
    timeZone: 'Asia/Shanghai',
  }
  const report = buildUsageReport(
    store.events().map((item) => ({ event: item, projectId: null,
      groupId: null, projectName: null })),
    query,
    [adapter.descriptor],
  )
  assert.equal(report.projectsInScope.length, 0)
  assert.equal(report.unassignedEventCount, 1)
  assert.equal(metricValue(report.totals.total), 17087)

  const sheets = readXlsxSheets(new Uint8Array(await workbookBytes(buildWorkbookSnapshot(report, query, '2026-01-01T09:00:00.000Z'))))
  assert.equal(sheetValue(sheets, '汇总', '输入'), 17084)
  assert.equal(sheetValue(sheets, '汇总', '输出'), 3)
  assert.equal(sheetValue(sheets, '汇总', '缓存命中'), 0)
  assert.equal(sheetValue(sheets, '汇总', '总量'), 17087)
  assert.equal(sheetValue(sheets, '汇总', '待归属条数'), 1)
  const detail = sheets.find((item) => item.name === '明细')
  assert.deepEqual(detail?.rows[0], ['层级', '名称', '补充说明', '输入', '输出', '缓存命中', '耗时', '总量'])
  assert.equal(detail?.rows.length, 1)
})
