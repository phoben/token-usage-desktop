import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { statDay } from '../../../usage/aggregate'
import { applyEvents } from '../../../usage/apply'
import { known, metricValue, unsupportedMetric } from '../../../usage/metric'
import { createMemoryEventStore } from '../../../usage/memory-store'
import { buildUsageReport } from '../../../usage/report'
import { buildWorkbookSnapshot } from '../../../usage/export-snapshot'
import { workbookBytes } from '../../../usage/write-workbook'
import { readXlsxSheets } from '../../../usage/read-xlsx-cells'
import { ingest, startIngestion } from '../../ingest'
import type { SourceAdapter } from '../../types'
import { createCodexAdapter } from '../codex/adapter'
import { claudeDescriptor, createClaudeAdapter } from './adapter'

test('claude transcripts return today before history and a rescan adds nothing', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-claude-order-'))
  const home = path.join(root, 'claude')
  mkdirSync(path.join(home, 'projects', 'demo'), { recursive: true })
  const now = new Date().toISOString()
  writeFileSync(
    path.join(home, 'projects', 'demo', 'one.jsonl'),
    [
      JSON.stringify({
        type: 'assistant',
        timestamp: '2026-12-01T01:00:00.000Z',
        message: { id: 'msg-history', model: 'claude-sonnet-4-5', usage: { input_tokens: 1, output_tokens: 1 } },
      }),
      JSON.stringify({
        type: 'assistant',
        timestamp: now,
        message: { id: 'msg-today', model: 'claude-sonnet-4-5', usage: { input_tokens: 2, output_tokens: 2 } },
      }),
    ].join('\n'),
  )
  const adapter = createClaudeAdapter(home)
  const todayBatch = adapter.readBatch('claude-sessions', null)
  assert.equal(todayBatch.events.length, 1)
  assert.equal(todayBatch.cursor, 'history')
  assert.equal(statDay(todayBatch.events[0]?.occurredAt ?? '', 'Asia/Shanghai'), statDay(now, 'Asia/Shanghai'))
  const historyBatch = adapter.readBatch('claude-sessions', todayBatch.cursor)
  assert.equal(historyBatch.done, true)
  assert.equal(historyBatch.events.length, 1)
  assert.equal(historyBatch.events[0]?.eventKey === todayBatch.events[0]?.eventKey, false)
  const store = createMemoryEventStore()
  applyEvents(store, [...todayBatch.events, ...historyBatch.events])
  const replay = applyEvents(store, [...todayBatch.events, ...historyBatch.events])
  assert.equal(replay.inserted, 0)
  assert.equal(replay.replaced, 0)
  assert.equal(store.events().length, 2)
})

test('a failing third source still lets Codex and Claude Code refresh, query, and export', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-claude-'))
  const now = new Date().toISOString()
  const codexHome = path.join(root, 'codex')
  const claudeHome = path.join(root, 'claude')
  mkdirSync(path.join(codexHome, 'sessions'), { recursive: true })
  mkdirSync(path.join(claudeHome, 'projects', 'demo'), { recursive: true })
  writeFileSync(
    path.join(codexHome, 'sessions', 'one.jsonl'),
    JSON.stringify({
      timestamp: now,
      type: 'token_usage_record',
      payload: {
        response_id: 'local-response',
        usage: {
          input_tokens: 20,
          cached_input_tokens: 8,
          cache_write_input_tokens: 0,
          output_tokens: 2,
          reasoning_output_tokens: 0,
          total_tokens: 22,
        },
      },
    }),
  )
  writeFileSync(
    path.join(claudeHome, 'projects', 'demo', 'one.jsonl'),
    JSON.stringify({
      type: 'assistant',
      timestamp: now,
      message: {
        id: 'msg-local-1',
        model: 'claude-sonnet-4-5',
        usage: {
          input_tokens: 10,
          cache_read_input_tokens: 4,
          cache_creation_input_tokens: 6,
          output_tokens: 3,
        },
      },
    }),
  )
  const failing: SourceAdapter = {
    descriptor: {
      toolId: 'fixture-tool',
      displayName: 'Fixture Tool',
      iconKey: 'fixture-tool',
      platforms: ['win32'],
      durationCapability: 'unsupported',
    },
    discover() {
      throw new Error('第三来源不可读')
    },
    readBatch() {
      return { events: [], cursor: null, done: true }
    },
  }
  const adapters = [createCodexAdapter(codexHome), createClaudeAdapter(claudeHome), failing]
  const store = createMemoryEventStore()
  applyEvents(store, [
    {
      toolId: 'claude-code',
      sourceId: 'claude-sessions',
      eventKey: 'kept-history',
      occurredAt: '2026-12-01T01:00:00.000Z',
      model: null,
      revision: 1,
      usage: {
        uncachedInput: known(1),
        cacheRead: known(0),
        cacheWrite: unsupportedMetric,
        output: known(1),
      },
    },
  ])
  const running = startIngestion(adapters, store, { intervalMs: 60_000 })
  running.stop()
  assert.equal(store.events().some((event) => event.eventKey === 'kept-history'), true)
  assert.equal(store.events().some((event) => event.toolId === 'fixture-tool'), false)

  const results = ingest(adapters, store)
  const failed = results.find((result) => result.toolId === 'fixture-tool')
  assert.equal(failed?.error, '第三来源不可读')
  assert.equal(failed?.apply, null)
  const again = ingest(adapters, store)
  assert.equal(again.filter((result) => result.apply !== null).every((result) => result.apply?.inserted === 0), true)
  assert.equal(store.events().some((event) => event.toolId === 'fixture-tool'), false)

  const today = statDay(now, 'Asia/Shanghai')
  const query = {
    projectId: null,
      groupId: null,
    toolId: null,
    model: null,
    startDay: '2026-12-01',
    endDay: today,
    today,
    timeZone: 'Asia/Shanghai',
  }
  const codexAdapter = adapters[0]
  assert.ok(codexAdapter !== undefined)
  const report = buildUsageReport(
    store.events().map((event) => ({ event, projectId: null,
      groupId: null, projectName: null })),
    query,
    [codexAdapter.descriptor, claudeDescriptor, failing.descriptor],
  )
  assert.equal(metricValue(report.totals.total), 47)
  const claudeOnly = buildUsageReport(
    store.events().map((event) => ({ event, projectId: null,
      groupId: null, projectName: null })),
    { ...query, toolId: 'claude-code' },
    [claudeDescriptor],
  )
  assert.equal(metricValue(claudeOnly.totals.total), 25)
  const snapshot = buildWorkbookSnapshot(report, query, now)
  assert.deepEqual(
    snapshot.details.map((row) => row.tool),
    ['Claude Code', 'Codex'],
  )
  const sheets = readXlsxSheets(new Uint8Array(await workbookBytes(snapshot)))
  assert.equal(sheets.find((item) => item.name === '汇总')?.rows.find((row) => row[0] === '总量')?.[1], 47)
  const detail = sheets.find((item) => item.name === '明细')
  assert.equal(detail?.rows.some((row) => row[1] === 'Fixture Tool'), false)
  assert.equal(detail?.rows.some((row) => row.includes(0)), false)
})

test('a missing or unreadable Claude directory adds no usage', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-claude-missing-'))
  const missing = createClaudeAdapter(path.join(root, 'absent'))
  const blockedHome = path.join(root, 'blocked')
  mkdirSync(blockedHome)
  writeFileSync(path.join(blockedHome, 'projects'), 'not-a-directory')
  const blocked = createClaudeAdapter(blockedHome)
  const store = createMemoryEventStore()
  const results = ingest([missing, blocked], store)
  assert.deepEqual(
    results.map((result) => result.discovery.readability),
    ['not-found', 'denied'],
  )
  assert.equal(results.every((result) => result.apply === null), true)
  assert.equal(store.events().length, 0)
  assert.equal(missing.readBatch('claude-sessions', null).events.length, 0)
  assert.equal(blocked.readBatch('claude-sessions', null).events.length, 0)
})
