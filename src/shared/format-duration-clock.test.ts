import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDurationHhMmSs } from './format-duration-clock'

test('formatDurationHhMmSs writes zero-padded hh:mm:ss from milliseconds', () => {
  assert.equal(formatDurationHhMmSs(0), '00:00:00')
  assert.equal(formatDurationHhMmSs(3_661_000), '01:01:01')
  assert.equal(formatDurationHhMmSs(229_000), '00:03:49')
  assert.equal(formatDurationHhMmSs(112_424_000), '31:13:44')
})