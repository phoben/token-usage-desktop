import assert from 'node:assert/strict'
import test from 'node:test'
import dayjs from 'dayjs'
import { initialLiveDateSelection, orderCalendarRange, sameCalendarRange } from './date-range'

test('initialLiveDateSelection defaults to the last seven calendar days', () => {
  const now = new Date('2026-12-05T10:15:00+08:00')
  const selection = initialLiveDateSelection('Asia/Shanghai', now)
  assert.equal(selection.key, 'week')
  assert.equal(selection.label, '近 7 天')
  assert.equal(selection.start.format('YYYY-MM-DD'), '2026-11-29')
  assert.equal(selection.end.format('YYYY-MM-DD'), '2026-12-05')
  assert.equal(selection.end.isSame(dayjs('2026-12-05'), 'day'), true)
})

test('sameCalendarRange ignores time-of-day and orderCalendarRange normalizes inverted ranges', () => {
  const morning = dayjs('2026-12-01T08:00:00')
  const evening = dayjs('2026-12-01T21:00:00')
  const next = dayjs('2026-12-08T12:00:00')
  assert.equal(sameCalendarRange(morning, next, evening, next.startOf('day')), true)
  assert.equal(sameCalendarRange(morning, next, morning, next.add(1, 'day')), false)
  const ordered = orderCalendarRange(next, morning)
  assert.equal(ordered.start.format('YYYY-MM-DD'), '2026-12-01')
  assert.equal(ordered.end.format('YYYY-MM-DD'), '2026-12-08')
  assert.equal(ordered.start.hour(), 0)
  assert.equal(ordered.end.hour(), 0)
})