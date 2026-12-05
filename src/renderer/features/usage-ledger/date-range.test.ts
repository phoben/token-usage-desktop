import assert from 'node:assert/strict'
import test from 'node:test'
import dayjs from 'dayjs'
import { initialLiveDateSelection } from './date-range'

test('initialLiveDateSelection defaults to the last seven calendar days', () => {
  const now = new Date('2026-12-05T10:15:00+08:00')
  const selection = initialLiveDateSelection('Asia/Shanghai', now)
  assert.equal(selection.key, 'week')
  assert.equal(selection.label, '近 7 天')
  assert.equal(selection.start.format('YYYY-MM-DD'), '2026-11-29')
  assert.equal(selection.end.format('YYYY-MM-DD'), '2026-12-05')
  assert.equal(selection.end.isSame(dayjs('2026-12-05'), 'day'), true)
})