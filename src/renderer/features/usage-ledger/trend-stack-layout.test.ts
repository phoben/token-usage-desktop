import assert from 'node:assert/strict'
import test from 'node:test'
import { sortTrendStackSegments, visualStackValues } from './trend-stack-layout'

test('stack segments sort ascending so the largest value stacks on top', () => {
  const sorted = sortTrendStackSegments([
    { key: 'codex', value: 900 },
    { key: 'claude', value: 50 },
    { key: 'grok', value: 180 },
  ])
  assert.deepEqual(
    sorted.map((item) => item.key),
    ['claude', 'grok', 'codex'],
  )
})

test('visual stack values keep the day total while lifting tiny slices', () => {
  const visual = visualStackValues([900, 50, 20], 970, 0.05)
  assert.equal(visual.length, 3)
  const sum = visual.reduce((left, right) => left + right, 0)
  assert.ok(Math.abs(sum - 970) < 0.01)
  assert.ok((visual[1] ?? 0) > 20)
  assert.ok((visual[2] ?? 0) > 20)
})