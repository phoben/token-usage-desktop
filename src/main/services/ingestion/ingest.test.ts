import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { aggregate } from '../usage/aggregate'
import { applyEvents } from '../usage/apply'
import type { CanonicalEvent } from '../usage/event'
import { createMemoryEventStore } from '../usage/memory-store'
import { known, unsupportedMetric, type Metric } from '../usage/metric'

function knownValue(metric: Metric): number {
  assert.equal(metric.state, 'known')
  if (metric.state !== 'known') {
    throw new Error('用量不是已知数值')
  }
  return metric.value
}
import { createRegistry, ingest, startIngestion } from './ingest'
import { PRODUCTION_TOOL_ALLOWLIST } from './production-allowlist'
import { productionAdapters } from './production-registry'
import { fixtureToolAdapter } from './sources/fixture-tool/adapter'
import type { SourceAdapter } from './types'

const companionEvent: CanonicalEvent = {
  toolId: 'companion-tool',
  sourceId: 'companion-local',
  eventKey: 'companion-1',
  occurredAt: '2026-12-03T04:00:00.000Z',
  model: null,
  revision: 1,
  usage: {
    uncachedInput: known(4),
    cacheRead: known(0),
    cacheWrite: unsupportedMetric,
    output: known(1),
  },
}

const companionAdapter: SourceAdapter = {
  descriptor: {
    toolId: 'companion-tool',
    displayName: 'Companion',
    iconKey: 'companion-tool',
    platforms: ['win32'],
    durationCapability: 'unsupported',
  },
  discover() {
    return [{ sourceId: 'companion-local', readability: 'readable', version: '1', diagnostic: '' }]
  },
  readBatch() {
    return { events: [companionEvent], cursor: null, done: true }
  },
}

test('startup ingestion writes today before history', async () => {
  const adapter: SourceAdapter = {
    descriptor: companionAdapter.descriptor,
    discover: companionAdapter.discover,
    readBatch(_sourceId, cursor) {
      if (cursor === null) {
        return { events: [companionEvent], cursor: 'history', done: false }
      }
      return {
        events: [{ ...companionEvent, eventKey: 'companion-history', occurredAt: '2026-12-02T04:00:00.000Z' }],
        cursor: null,
        done: true,
      }
    },
  }
  const store = createMemoryEventStore()
  const running = startIngestion([adapter], store, { intervalMs: 60_000 })
  try {
    assert.deepEqual(store.events().map((event) => event.eventKey), ['companion-1'])
    await new Promise<void>((resolve) => {
      setImmediate(resolve)
    })
    assert.deepEqual(
      store.events().map((event) => event.eventKey).sort(),
      ['companion-1', 'companion-history'],
    )
  } finally {
    running.stop()
  }
})

test('production registry ships built-in tool adapters, not the fixture tool', () => {
  assert.deepEqual(
    productionAdapters.map((adapter) => adapter.descriptor.toolId),
    [...PRODUCTION_TOOL_ALLOWLIST],
  )
})

test('fixture tool is discovered, filtered, and keeps unsupported sources empty', () => {
  const store = createMemoryEventStore()
  const registry = createRegistry([fixtureToolAdapter, companionAdapter])
  const results = ingest(registry, store)
  const blocked = results.find((result) => result.discovery.sourceId === 'fixture-blocked')
  assert.ok(blocked !== undefined)
  assert.equal(blocked.discovery.readability, 'unsupported')
  assert.equal(blocked.apply, null)
  assert.equal(
    store.events().some((event) => event.sourceId === 'fixture-blocked'),
    false,
  )

  const today = aggregate(store.events(), {
    toolId: 'fixture-tool',
    day: '2026-12-03',
    timeZone: 'Asia/Shanghai',
  })
  assert.equal(knownValue(today.total), 8)
  assert.equal(today.incomplete, false)

  const history = aggregate(store.events(), {
    toolId: 'fixture-tool',
    day: '2026-12-02',
    timeZone: 'Asia/Shanghai',
  })
  assert.equal(history.incomplete, true)
  assert.equal(history.cache.state, 'unknown')
  assert.equal(history.knownInputSubtotal, 3)

  const companion = aggregate(store.events(), {
    toolId: 'companion-tool',
    day: '2026-12-03',
    timeZone: 'Asia/Shanghai',
  })
  assert.equal(knownValue(companion.total), 5)
})

test('one failing tool does not block another and replay adds no rows', () => {
  const failing: SourceAdapter = {
    descriptor: {
      toolId: 'failing-tool',
      displayName: 'Failing',
      iconKey: 'failing-tool',
      platforms: ['win32'],
      durationCapability: 'unsupported',
    },
    discover() {
      throw new Error('格式不支持')
    },
    readBatch() {
      return { events: [], cursor: null, done: true }
    },
  }
  const store = createMemoryEventStore()
  const first = ingest(createRegistry([failing, companionAdapter]), store)
  assert.equal(first[0]?.error, '格式不支持')
  assert.equal(store.events().length, 1)
  const replay = applyEvents(store, [companionEvent])
  assert.equal(replay.inserted, 0)
  assert.equal(store.events().length, 1)
})

test('duplicate registration is rejected', () => {
  assert.throws(() => createRegistry([fixtureToolAdapter, fixtureToolAdapter]), /工具重复注册/)
})

test('fixture icon is a local svg without a script', () => {
  const svg = readFileSync('src/renderer/assets/tool-icons/fixture-tool.svg', 'utf8')
  assert.match(svg, /viewBox="0 0 24 24"/)
  assert.equal(svg.includes('<script'), false)
  assert.equal(fixtureToolAdapter.descriptor.iconKey, 'fixture-tool')
})
