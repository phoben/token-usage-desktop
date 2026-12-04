import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { aggregate, statDay } from '../../../usage/aggregate'
import { applyEvents } from '../../../usage/apply'
import { createMemoryEventStore } from '../../../usage/memory-store'
import { metricValue } from '../../../usage/metric'
import { buildUsageReport } from '../../../usage/report'
import { ingest } from '../../ingest'
import { createCodexAdapter } from './adapter'
import { digest, parseCodexRollout } from './parse'

const sourceId = 'codex-sessions'

test('two Codex shapes keep equal-usage responses apart and ignore cumulative mirrors', () => {
  const parsed = parseCodexRollout(readFileSync('tests/fixtures/codex/two-shapes.jsonl', 'utf8'), sourceId)
  assert.equal(parsed.events.length, 3)
  assert.equal(parsed.contextFills, 1)
  assert.equal(parsed.mirroredTokenCounts, 3)
  assert.equal(parsed.gaps, 0)
  const serialized = JSON.stringify(parsed.events)
  assert.equal(serialized.includes('prompt-body-should-stay-out'), false)
  assert.equal(serialized.includes('secret'), false)
  assert.equal(serialized.includes('response-a'), false)
  assert.equal(serialized.includes('response-b'), false)
  const keys = new Set(parsed.events.map((event) => event.eventKey))
  assert.equal(keys.size, 3)
  assert.equal(keys.has(digest('response', 'response-a')), true)
  assert.equal(keys.has(digest('response', 'response-b')), true)
  const repeated = parsed.events.filter((event) => metricValue(event.usage.output) === 6)
  assert.equal(repeated.length, 2)
  assert.notEqual(repeated[0]?.eventKey, repeated[1]?.eventKey)
  const store = createMemoryEventStore()
  const first = applyEvents(store, parsed.events)
  const second = applyEvents(store, parsed.events)
  assert.equal(first.inserted, 3)
  assert.equal(second.inserted, 0)
  assert.equal(second.replaced, 0)
  const booked = aggregate(store.events(), { toolId: 'codex', day: null, timeZone: 'Asia/Shanghai' })
  assert.equal(metricValue(booked.input), 701536)
  assert.equal(metricValue(booked.cache), 701194)
  assert.equal(metricValue(booked.output), 17)
  assert.equal(metricValue(booked.total), 701553)
})

test('legacy token counts with the same numbers stay separate events', () => {
  const parsed = parseCodexRollout(readFileSync('tests/fixtures/codex/legacy-only.jsonl', 'utf8'), sourceId)
  assert.equal(parsed.events.length, 2)
  assert.equal(parsed.gaps, 0)
  assert.notEqual(parsed.events[0]?.eventKey, parsed.events[1]?.eventKey)
  const store = createMemoryEventStore()
  applyEvents(store, parsed.events)
  const booked = aggregate(store.events(), { toolId: 'codex', day: null, timeZone: 'Asia/Shanghai' })
  assert.equal(metricValue(booked.total), 60)
})

test('Codex read returns today before history and a rescan adds nothing', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'codex-adapter-'))
  try {
    const today = new Date().toISOString()
    const yesterday = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
    mkdirSync(path.join(home, 'sessions'))
    writeFileSync(
      path.join(home, 'sessions', 'sample.jsonl'),
      `${line(today, 'response-today', 8, 2, 3)}\n${line(yesterday, 'response-history', 4, 1, 1)}\n`,
    )
    const adapter = createCodexAdapter(home)
    const discovered = adapter.discover()
    assert.equal(discovered[0]?.readability, 'readable')
    assert.equal(discovered[0]?.diagnostic.includes('secret'), false)
    const todayBatch = adapter.readBatch(sourceId, null)
    assert.equal(todayBatch.done, false)
    assert.equal(todayBatch.events.length, 1)
    assert.equal(statDay(todayBatch.events[0]?.occurredAt ?? '', 'Asia/Shanghai'), statDay(today, 'Asia/Shanghai'))
    const historyBatch = adapter.readBatch(sourceId, todayBatch.cursor)
    assert.equal(historyBatch.done, true)
    assert.equal(historyBatch.events.length, 1)
    assert.notEqual(statDay(historyBatch.events[0]?.occurredAt ?? '', 'Asia/Shanghai'), statDay(today, 'Asia/Shanghai'))
    const store = createMemoryEventStore()
    const first = ingest([adapter], store)
    const second = ingest([adapter], store)
    assert.equal(first[0]?.apply?.inserted, 2)
    assert.equal(second[0]?.apply?.inserted, 0)
    assert.equal(second[0]?.apply?.replaced, 0)
    const report = buildUsageReport(
      store.events().map((event) => ({ event, projectId: null,
      groupId: null, projectName: null })),
      {
        projectId: null,
      groupId: null,
        toolId: 'codex',
        model: null,
        startDay: '2000-01-01',
        endDay: '2100-01-01',
        today: statDay(today, 'Asia/Shanghai'),
        timeZone: 'Asia/Shanghai',
      },
      [adapter.descriptor],
    )
    assert.equal(report.projectsInScope.length, 0)
    assert.equal(report.unassignedEventCount, 2)
    assert.equal(report.totals.total.state, 'known')
    assert.equal(report.totals.total.state === 'known' ? report.totals.total.value : 0, 16)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

function line(timestamp: string, responseId: string, input: number, cached: number, output: number): string {
  return JSON.stringify({
    timestamp,
    type: 'token_usage_record',
    payload: {
      response_id: responseId,
      usage: {
        input_tokens: input,
        cached_input_tokens: cached,
        cache_write_input_tokens: 0,
        output_tokens: output,
        reasoning_output_tokens: 0,
        total_tokens: input + output,
      },
    },
  })
}
