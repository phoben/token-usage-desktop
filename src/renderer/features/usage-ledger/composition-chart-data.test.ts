import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCompositionSlices } from './composition-chart-data'

test('buildCompositionSlices keeps only known positive values', () => {
  const slices = buildCompositionSlices({
    input: 600,
    output: 400,
    cache: 100,
    total: 1000,
    inputShare: 0.6,
    outputShare: 0.4,
    cacheShare: 0.1,
  })
  assert.equal(slices.length, 3)
  assert.equal(slices[0]?.key, 'input')
})