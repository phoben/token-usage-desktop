import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTrendColumnHitZones } from './trend-column-hit-zones'

const plotArea = { x: 56, y: 8, width: 504, height: 188 }

test('buildTrendColumnHitZones splits the plot area into one equal band per row', () => {
  const zones = buildTrendColumnHitZones(plotArea, 14)
  assert.equal(zones.length, 14)
  assert.deepEqual(zones[0], { x: 56, y: 8, width: 36, height: 188 })
  assert.deepEqual(zones[13], { x: 524, y: 8, width: 36, height: 188 })
})

test('buildTrendColumnHitZones covers the full plot width when many rows shrink each bar', () => {
  const zones = buildTrendColumnHitZones(plotArea, 31)
  const bandWidth = plotArea.width / 31
  assert.equal(zones[0]?.x, plotArea.x)
  const last = zones[zones.length - 1]
  assert.ok(last !== undefined)
  assert.ok(Math.abs(last.x + bandWidth - (plotArea.x + plotArea.width)) < 0.001)
})

test('buildTrendColumnHitZones returns no zones when there is nothing to render', () => {
  assert.deepEqual(buildTrendColumnHitZones(plotArea, 0), [])
})