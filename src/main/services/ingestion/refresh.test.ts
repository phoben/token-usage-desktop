import assert from 'node:assert/strict'
import { appendFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { statDay } from '../usage/aggregate'
import { createMemoryEventStore } from '../usage/memory-store'
import { metricValue } from '../usage/metric'
import { buildUsageReport } from '../usage/report'
import { delayedScanIntervalMs, liveScanIntervalMs, standardScanIntervalMs, startIngestion } from './ingest'
import { createCodexAdapter } from './sources/codex/adapter'
import { digest } from './sources/codex/parse'

const sampleCount = 20
const sampleIntervalMs = 200
const visibilityThresholdMs = 60_000

test('the live scan interval stays inside the one-minute visibility threshold', () => {
  assert.equal(liveScanIntervalMs, 10_000)
  assert.equal(standardScanIntervalMs, 60_000)
  assert.equal(delayedScanIntervalMs, 300_000)
  assert.equal(liveScanIntervalMs < visibilityThresholdMs, true)
})

test('a running ingestion sees new files and appends once', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'codex-refresh-'))
  const sessions = path.join(home, 'sessions')
  mkdirSync(sessions)
  const store = createMemoryEventStore()
  const running = startIngestion([createCodexAdapter(home)], store, { intervalMs: sampleIntervalMs })
  const newLatencies: number[] = []
  const appendLatencies: number[] = []
  try {
    for (let index = 0; index < sampleCount; index += 1) {
      const responseId = `new-${index}`
      writeFileSync(path.join(sessions, `new-${index}.jsonl`), usageLine(new Date().toISOString(), responseId), 'utf8')
      newLatencies.push(await waitUntilVisible(store, responseId))
    }
    const appendPath = path.join(sessions, 'growing.jsonl')
    writeFileSync(appendPath, '', 'utf8')
    for (let index = 0; index < sampleCount; index += 1) {
      const responseId = `append-${index}`
      appendFileSync(appendPath, `${usageLine(new Date().toISOString(), responseId)}\n`, 'utf8')
      appendLatencies.push(await waitUntilVisible(store, responseId))
    }
    const historyId = 'history-once'
    writeFileSync(
      path.join(sessions, 'history.jsonl'),
      usageLine(new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(), historyId),
      'utf8',
    )
    await waitUntilVisible(store, historyId)
    const settled = store.events().length
    await delay(sampleIntervalMs * 3)
    assert.equal(store.events().length, settled)
    const today = statDay(new Date().toISOString(), 'Asia/Shanghai')
    const report = buildUsageReport(
      store.events().map((event) => ({ event, projectId: null,
      groupId: null, projectName: null })),
      {
        projectId: null,
      groupId: null,
        toolId: 'codex',
        model: null,
        startDay: today,
        endDay: today,
        today,
        timeZone: 'Asia/Shanghai',
      },
      [],
    )
    assert.equal(report.unassignedEventCount, sampleCount * 2)
    assert.equal(metricValue(report.totals.total), sampleCount * 2 * 11)
    const failures = [...newLatencies, ...appendLatencies].filter((elapsed) => elapsed >= visibilityThresholdMs)
    console.log(
      `refresh samples new=${sampleCount} append=${sampleCount} interval=${sampleIntervalMs} shippedInterval=${standardScanIntervalMs} threshold=${visibilityThresholdMs} fail=${failures.length} maxNew=${Math.max(...newLatencies)} maxAppend=${Math.max(...appendLatencies)}`,
    )
    assert.equal(failures.length, 0)
  } finally {
    running.stop()
    rmSync(home, { recursive: true, force: true })
  }
})

test('today is stored before history and a second scan does not add either again', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'codex-order-'))
  mkdirSync(path.join(home, 'sessions'))
  const todayId = 'order-today'
  const historyId = 'order-history'
  writeFileSync(
    path.join(home, 'sessions', 'both.jsonl'),
    `${usageLine(new Date().toISOString(), todayId)}\n${usageLine(new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(), historyId)}\n`,
    'utf8',
  )
  const inner = createMemoryEventStore()
  const order: string[] = []
  const running = startIngestion(
    [createCodexAdapter(home)],
    {
      get: inner.get,
      insert(event) {
        order.push(event.eventKey)
        inner.insert(event)
      },
      replace: inner.replace,
    },
    { intervalMs: 60_000 },
  )
  try {
    assert.equal(order.length, 0)
    await running.whenIdle()
    assert.deepEqual(order, [digest('response', todayId), digest('response', historyId)])
    await delay(50)
    assert.equal(inner.events().length, 2)
  } finally {
    running.stop()
    rmSync(home, { recursive: true, force: true })
  }
})

async function waitUntilVisible(store: { events(): readonly { eventKey: string }[] }, responseId: string): Promise<number> {
  const key = digest('response', responseId)
  const started = performance.now()
  while (performance.now() - started < visibilityThresholdMs) {
    if (store.events().some((event) => event.eventKey === key)) {
      return performance.now() - started
    }
    await delay(20)
  }
  throw new Error(`样本 ${responseId} 超过 ${visibilityThresholdMs} ms 仍不可见`)
}

function usageLine(timestamp: string, responseId: string): string {
  return JSON.stringify({
    timestamp,
    type: 'token_usage_record',
    payload: {
      response_id: responseId,
      usage: {
        input_tokens: 10,
        cached_input_tokens: 0,
        cache_write_input_tokens: 0,
        output_tokens: 1,
        reasoning_output_tokens: 0,
        total_tokens: 11,
      },
    },
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}
