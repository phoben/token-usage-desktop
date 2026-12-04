import assert from 'node:assert/strict'
import test from 'node:test'
import { durationClockParts, formatDurationMetric } from './format-duration'

test('durationClockParts splits millisecond values below one second', () => {
  assert.deepEqual(durationClockParts(450), { kind: 'ms', ms: 450 })
})

test('durationClockParts splits clock values at one second and above', () => {
  assert.deepEqual(durationClockParts(3_661_000), { kind: 'clock', hours: 1, minutes: 1, seconds: 1 })
})

test('metric duration uses one decimal hour without wrapping units', () => {
  assert.equal(formatDurationMetric(112_424_000), '31.2小时')
  assert.equal(formatDurationMetric(0), '0.0小时')
  assert.equal(formatDurationMetric(3_600_000), '1.0小时')
})