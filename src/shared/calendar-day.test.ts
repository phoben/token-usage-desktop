import assert from 'node:assert/strict'
import test from 'node:test'
import { calendarDaySpan, enumerateCalendarDays, shiftCalendarDay } from './calendar-day'

test('enumerateCalendarDays walks inclusive ranges', () => {
  assert.deepEqual(enumerateCalendarDays('2026-12-01', '2026-12-03'), ['2026-12-01', '2026-12-02', '2026-12-03'])
  assert.equal(calendarDaySpan('2026-12-03', '2026-12-03'), 1)
})

test('calendarDaySpan uses inclusive day math without allocating the range', () => {
  assert.equal(calendarDaySpan('2025-01-01', '2026-03-08'), 432)
  assert.equal(calendarDaySpan('2026-03-08', '2026-01-01'), 0)
})

test('enumerateCalendarDays rejects inverted ranges', () => {
  assert.throws(() => enumerateCalendarDays('2026-03-08', '2026-01-01'), /统计日期范围无效/)
})

test('shiftCalendarDay crosses month boundaries', () => {
  assert.equal(shiftCalendarDay('2026-11-30', 1), '2026-12-01')
  assert.equal(shiftCalendarDay('2026-12-01', -1), '2026-11-30')
})