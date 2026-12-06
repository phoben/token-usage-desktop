import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { ReportMetric } from '../../../../../shared/contracts/usage-report'
import { statDay } from '../../../usage/aggregate'
import { applyEvents } from '../../../usage/apply'
import type { CanonicalEvent } from '../../../usage/event'
import { createMemoryEventStore } from '../../../usage/memory-store'
import type { Metric } from '../../../usage/metric'
import { buildUsageReport } from '../../../usage/report'
import { createCodexAdapter } from './adapter'
import { parseCodexRollout } from './parse'

const codexHome = path.join(homedir(), '.codex')
const sessions = path.join(codexHome, 'sessions')

test('installed Codex sessions reconcile once and a rescan adds nothing', () => {
  if (!existsSync(sessions)) {
    return
  }
  const texts = readSessionTexts(codexHome)
  const expected = independentAccount(texts)
  const parsed = texts.flatMap((text) => [...parseCodexRollout(text, 'codex-sessions').events])
  const events = collapse(parsed)
  assert.equal(events.length, expected.count)
  assertEqualUsageStaysDistinct(events)
  for (const event of events) {
    assert.match(event.eventKey, /^[a-f0-9]{64}$/)
    assert.equal(event.sourceId, 'codex-sessions')
    if (event.model !== null) {
      assert.match(event.model, /^[A-Za-z0-9._-]{1,40}$/)
    }
  }
  const store = createMemoryEventStore()
  const first = applyEvents(store, events)
  const second = applyEvents(store, events)
  assert.equal(first.inserted, expected.count)
  assert.equal(second.inserted, 0)
  assert.equal(second.replaced, 0)
  const today = statDay(new Date().toISOString(), 'Asia/Shanghai')
  const todayEvents = events.filter((event) => statDay(event.occurredAt, 'Asia/Shanghai') === today)
  const historyEvents = events.filter((event) => statDay(event.occurredAt, 'Asia/Shanghai') !== today)
  assert.equal(todayEvents.length + historyEvents.length, events.length)
  const report = buildUsageReport(
    events.map((event) => ({ event, projectId: null,
      groupId: null, projectName: null })),
    {
      projectId: null,
      groupId: null,
      toolId: null,
      model: null,
      startDay: '2000-01-01',
      endDay: '2100-01-01',
      today,
      timeZone: 'Asia/Shanghai',
    },
    [createCodexAdapter(codexHome).descriptor],
  )
  assert.equal(report.projectsInScope.length, 0)
  assert.equal(report.unassignedEventCount, expected.count)
  assert.equal(metricOf(report.totals.input), expected.input)
  assert.equal(metricOf(report.totals.cache), expected.cached)
  assert.equal(metricOf(report.totals.output), expected.output)
  assert.equal(metricOf(report.totals.total), expected.input + expected.output)
  const discovered = createCodexAdapter(codexHome).discover()
  assert.equal(discovered[0]?.readability, 'readable')
  assert.equal(discovered[0]?.version?.includes('0.172.0'), true)
  assert.equal(/[\\/]/.test(discovered[0]?.diagnostic ?? ''), false)
})

function metricOf(metric: ReportMetric | Metric): number {
  assert.equal(metric.state, 'known')
  return metric.state === 'known' ? metric.value : -1
}

function readSessionTexts(home: string): string[] {
  const texts: string[] = []
  for (const folder of ['sessions', 'archived_sessions']) {
    walk(path.join(home, folder), (file) => {
      try {
        texts.push(readFileSync(file, 'utf8'))
      } catch {
        texts.push('')
      }
    })
  }
  return texts
}

function independentAccount(texts: readonly string[]): { count: number; input: number; cached: number; output: number } {
  const seen = new Map<string, { input: number; cached: number; output: number }>()
  for (const text of texts) {
    for (const line of text.split('\n')) {
      if (!line.includes('token_usage_record')) {
        continue
      }
      let row: unknown
      try {
        row = JSON.parse(line) as unknown
      } catch {
        continue
      }
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        continue
      }
      const record = row as Record<string, unknown>
      if (record.type !== 'token_usage_record' || typeof record.payload !== 'object' || record.payload === null) {
        continue
      }
      const payload = record.payload as Record<string, unknown>
      const usage = payload.usage
      if (typeof payload.response_id !== 'string' || typeof usage !== 'object' || usage === null || typeof record.timestamp !== 'string') {
        continue
      }
      const numbers = usage as Record<string, unknown>
      if (typeof numbers.input_tokens !== 'number' || typeof numbers.cached_input_tokens !== 'number' || typeof numbers.output_tokens !== 'number') {
        continue
      }
      seen.set(payload.response_id, {
        input: numbers.input_tokens,
        cached: numbers.cached_input_tokens,
        output: numbers.output_tokens,
      })
    }
  }
  let input = 0
  let cached = 0
  let output = 0
  for (const usage of seen.values()) {
    input += usage.input
    cached += usage.cached
    output += usage.output
  }
  return { count: seen.size, input, cached, output }
}

function assertEqualUsageStaysDistinct(events: readonly CanonicalEvent[]): void {
  const bySignature = new Map<string, CanonicalEvent[]>()
  for (const event of events) {
    const { cacheRead, output, uncachedInput } = event.usage
    if (cacheRead.state !== 'known' || output.state !== 'known' || uncachedInput.state !== 'known') {
      continue
    }
    const signature = `${String(uncachedInput.value)}:${String(cacheRead.value)}:${String(output.value)}`
    const bucket = bySignature.get(signature) ?? []
    bucket.push(event)
    bySignature.set(signature, bucket)
  }
  for (const group of bySignature.values()) {
    if (group.length < 2) {
      continue
    }
    const keys = new Set(group.map((item) => item.eventKey))
    assert.equal(keys.size, group.length, '相同用量数值必须保留为独立事件')
  }
}

function collapse(events: readonly CanonicalEvent[]): CanonicalEvent[] {
  const byKey = new Map<string, CanonicalEvent>()
  for (const event of events) {
    const existing = byKey.get(event.eventKey)
    if (existing === undefined || (event.revision ?? 0) >= (existing.revision ?? 0)) {
      byKey.set(event.eventKey, event)
    }
  }
  return [...byKey.values()]
}

function walk(directory: string, visit: (file: string) => void): void {
  let names: string[]
  try {
    names = readdirSync(directory)
  } catch {
    return
  }
  for (const name of names) {
    const child = path.join(directory, name)
    let info: ReturnType<typeof statSync>
    try {
      info = statSync(child)
    } catch {
      continue
    }
    if (info.isDirectory()) {
      walk(child, visit)
      continue
    }
    if (name.endsWith('.jsonl') && info.size > 0 && info.size < 30_000_000) {
      visit(child)
    }
  }
}
