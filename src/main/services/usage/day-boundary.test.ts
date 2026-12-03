import assert from 'node:assert/strict'
import test from 'node:test'
import { aggregate } from './aggregate'
import { bucketByDay, calendarDay, missedCalendarDays, settleCalendar } from './day-boundary'
import { known } from './metric'
import type { StoredEvent } from './event'

const beforeMidnight = '2026-12-02T15:59:00.000Z'
const afterMidnight = '2026-12-02T16:00:00.000Z'

test('Shanghai midnight splits a pair and another zone keeps that instant on the previous day', () => {
  assert.equal(calendarDay(beforeMidnight, 'Asia/Shanghai'), '2026-12-02')
  assert.equal(calendarDay(afterMidnight, 'Asia/Shanghai'), '2026-12-03')
  assert.equal(calendarDay(afterMidnight, 'UTC'), '2026-12-02')
  const buckets = bucketByDay(
    [
      { id: 'late', occurredAt: beforeMidnight },
      { id: 'early', occurredAt: afterMidnight },
    ],
    'Asia/Shanghai',
  )
  assert.deepEqual(buckets.get('2026-12-02'), ['late'])
  assert.deepEqual(buckets.get('2026-12-03'), ['early'])
  const seen = [...buckets.values()].flat()
  assert.equal(new Set(seen).size, seen.length)
})

test('a missed day is named without inventing usage', () => {
  assert.deepEqual(missedCalendarDays('2026-12-01', '2026-12-03'), ['2026-12-02'])
  const event = sample('2026-12-03T01:00:00.000Z')
  const missed = aggregate([event], { toolId: null, day: '2026-12-02', timeZone: 'Asia/Shanghai' })
  assert.equal(missed.total.state, 'unknown')
  const present = aggregate([event], { toolId: null, day: '2026-12-03', timeZone: 'Asia/Shanghai' })
  assert.equal(present.total.state, 'known')
  if (present.total.state === 'known') {
    assert.equal(present.total.value, 11)
  }
})

test('a zone change and a midnight crossing keep each record on one day', () => {
  const events = [
    { id: 'late', occurredAt: beforeMidnight },
    { id: 'early', occurredAt: afterMidnight },
  ]
  const before = settleCalendar({
    now: new Date(beforeMidnight),
    timeZone: 'Asia/Shanghai',
    checkpoint: { lastSettledDay: null },
    events,
  })
  assert.equal(before.today, '2026-12-02')
  assert.deepEqual(before.buckets.get('2026-12-02'), ['late'])
  assert.deepEqual(before.buckets.get('2026-12-03'), ['early'])
  const crossed = settleCalendar({
    now: new Date(afterMidnight),
    timeZone: 'Asia/Shanghai',
    checkpoint: before.checkpoint,
    events,
  })
  assert.equal(crossed.today, '2026-12-03')
  assert.deepEqual(crossed.buckets.get('2026-12-03'), ['early'])
  const utc = settleCalendar({
    now: new Date(afterMidnight),
    timeZone: 'UTC',
    checkpoint: { lastSettledDay: null },
    events,
  })
  assert.equal(utc.today, '2026-12-02')
  assert.deepEqual(utc.buckets.get('2026-12-02'), ['late', 'early'])
  assert.equal(utc.buckets.has('2026-12-03'), false)
})

test('resume after a gap recalculates the missed day and leaves an empty day unknown', () => {
  const settled = settleCalendar({
    now: new Date('2026-12-03T04:00:00.000Z'),
    timeZone: 'Asia/Shanghai',
    checkpoint: { lastSettledDay: '2026-12-01' },
    events: [{ id: 'kept', occurredAt: '2026-12-02T04:00:00.000Z' }],
  })
  assert.deepEqual([...settled.missedDays], ['2026-12-02'])
  assert.deepEqual([...settled.emptyDays], [])
  assert.deepEqual(settled.buckets.get('2026-12-02'), ['kept'])
  assert.equal(settled.checkpoint.lastSettledDay, '2026-12-03')
  const empty = settleCalendar({
    now: new Date('2026-12-03T04:00:00.000Z'),
    timeZone: 'Asia/Shanghai',
    checkpoint: { lastSettledDay: '2026-12-01' },
    events: [],
  })
  assert.deepEqual([...empty.emptyDays], ['2026-12-02'])
  const missed = aggregate([], { toolId: null, day: '2026-12-02', timeZone: 'Asia/Shanghai' })
  assert.equal(missed.total.state, 'unknown')
})

function sample(occurredAt: string): StoredEvent {
  return {
    toolId: 'codex',
    sourceId: 'codex-sessions',
    eventKey: 'sample',
    occurredAt,
    model: null,
    revision: 1,
    usage: {
      uncachedInput: known(10),
      cacheRead: known(0),
      cacheWrite: known(0),
      output: known(1),
    },
  }
}
