import assert from 'node:assert/strict'
import test from 'node:test'
import { account } from './account'
import { aggregate } from './aggregate'
import { applyEvents } from './apply'
import { claudeDraft, claudeFinal, codexEvent } from './examples'
import { createMemoryEventStore } from './memory-store'
import { known, unknownMetric, unsupportedMetric, type Metric } from './metric'

function knownValue(metric: Metric): number {
  assert.equal(metric.state, 'known')
  if (metric.state !== 'known') {
    throw new Error('用量不是已知数值')
  }
  return metric.value
}

test('codex synthetic usage stays 110 when replayed', () => {
  const booked = account(codexEvent.usage)
  assert.equal(knownValue(booked.input), 100)
  assert.equal(knownValue(booked.cache), 80)
  assert.equal(knownValue(booked.output), 10)
  assert.equal(knownValue(booked.total), 110)
  assert.equal(booked.incomplete, false)

  const store = createMemoryEventStore()
  const replay = { ...codexEvent, model: 'gpt-5' }
  const first = applyEvents(store, [codexEvent, replay])
  const second = applyEvents(store, [codexEvent])
  assert.equal(first.inserted, 1)
  assert.equal(first.ignored, 1)
  assert.equal(second.inserted, 0)
  assert.equal(store.events().length, 1)
})

test('claude revision replaces output and totals 109', () => {
  const store = createMemoryEventStore()
  const first = applyEvents(store, [claudeDraft])
  const second = applyEvents(store, [claudeFinal, claudeDraft])
  assert.equal(first.inserted, 1)
  assert.equal(second.replaced, 1)
  assert.equal(second.ignored, 1)
  assert.equal(store.events().length, 1)

  const stored = store.events()[0]
  assert.ok(stored !== undefined)
  const booked = account(stored.usage)
  assert.equal(knownValue(booked.input), 100)
  assert.equal(knownValue(booked.cache), 70)
  assert.equal(knownValue(booked.output), 9)
  assert.equal(knownValue(booked.total), 109)
})

test('unknown order does not overwrite a confirmed revision', () => {
  const store = createMemoryEventStore()
  applyEvents(store, [claudeFinal])
  const unordered = { ...claudeFinal, revision: null, usage: { ...claudeFinal.usage, output: known(1) } }
  const result = applyEvents(store, [unordered])
  assert.equal(result.ignored, 1)
  const stored = store.events()[0]
  assert.ok(stored !== undefined)
  assert.equal(knownValue(stored.usage.output), 9)
})

test('unknown usage stays unknown instead of zero', () => {
  const booked = account({
    uncachedInput: unknownMetric,
    cacheRead: known(80),
    cacheWrite: unsupportedMetric,
    output: known(10),
  })
  assert.equal(booked.input.state, 'unknown')
  assert.equal(booked.total.state, 'unknown')
  assert.equal(knownValue(booked.cache), 80)
  assert.equal(booked.incomplete, true)
  assert.equal(booked.knownInputSubtotal, 80)

  const zero = account({
    uncachedInput: known(0),
    cacheRead: known(0),
    cacheWrite: unsupportedMetric,
    output: known(0),
  })
  assert.equal(knownValue(zero.input), 0)
  assert.equal(knownValue(zero.total), 0)
  assert.equal(zero.incomplete, false)
})

test('aggregate can select one tool and one day', () => {
  const store = createMemoryEventStore()
  applyEvents(store, [codexEvent, claudeFinal])
  const booked = aggregate(store.events(), {
    toolId: 'codex',
    day: '2026-12-03',
    timeZone: 'Asia/Shanghai',
  })
  assert.equal(knownValue(booked.total), 110)
})
