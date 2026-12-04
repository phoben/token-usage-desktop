import assert from 'node:assert/strict'
import test from 'node:test'
import { combineDurations } from './duration-account'
import { known, unknownMetric, unsupportedMetric } from './metric'

test('combineDurations sums known values and skips unknown when some are known', () => {
  assert.deepEqual(combineDurations([known(100), known(200)]), known(300))
  assert.deepEqual(combineDurations([known(100), unknownMetric]), known(100))
  assert.deepEqual(combineDurations([unknownMetric]), unknownMetric)
  assert.deepEqual(combineDurations([unsupportedMetric, unsupportedMetric]), unsupportedMetric)
  assert.deepEqual(combineDurations([]), unsupportedMetric)
})
