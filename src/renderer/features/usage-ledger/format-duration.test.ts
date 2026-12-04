import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDurationMetric } from './format-duration'

test('metric duration uses one decimal hour without wrapping units', () => {
  assert.equal(formatDurationMetric(112_424_000), '31.2小时')
  assert.equal(formatDurationMetric(0), '0.0小时')
  assert.equal(formatDurationMetric(3_600_000), '1.0小时')
})