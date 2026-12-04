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
  const inputSlice = slices.find((item) => item.key === 'input')
  assert.equal(inputSlice?.value, 500)
  const pieTotal = slices.reduce((sum, item) => sum + item.value, 0)
  assert.equal(pieTotal, 1000)
})

test('buildCompositionSlices partitions cache out of input for the pie', () => {
  const slices = buildCompositionSlices({
    input: 10363.4,
    output: 11.4,
    cache: 10237.1,
    total: 10374.8,
    inputShare: 0.999,
    outputShare: 0.001,
    cacheShare: 0.987,
  })
  assert.ok(Math.abs((slices.find((item) => item.key === 'input')?.value ?? 0) - 126.3) < 0.01)
  assert.equal(slices.find((item) => item.key === 'cache')?.value, 10237.1)
})