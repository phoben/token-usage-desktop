import assert from 'node:assert/strict'
import test from 'node:test'
import { sumColumnWidths } from './resizable-table'

test('sumColumnWidths totals numeric column widths', () => {
  const total = sumColumnWidths([
    { title: '名称', width: 200 },
    { title: '输入', width: 88 },
    { title: '输出', width: 96 },
  ])
  assert.equal(total, 384)
})