import { statDay } from './aggregate'

export function calendarDay(occurredAt: string, timeZone: string): string {
  return statDay(occurredAt, timeZone)
}

export function bucketByDay<T extends { readonly id: string; readonly occurredAt: string }>(
  events: readonly T[],
  timeZone: string,
): Map<string, readonly string[]> {
  const buckets = new Map<string, string[]>()
  for (const event of events) {
    const day = calendarDay(event.occurredAt, timeZone)
    const list = buckets.get(day) ?? []
    list.push(event.id)
    buckets.set(day, list)
  }
  return buckets
}

export type DayCheckpoint = {
  readonly lastSettledDay: string | null
}

export type SettledCalendar = {
  readonly today: string
  readonly missedDays: readonly string[]
  readonly emptyDays: readonly string[]
  readonly buckets: ReadonlyMap<string, readonly string[]>
  readonly checkpoint: DayCheckpoint
}

export function settleCalendar(input: {
  readonly now: Date
  readonly timeZone: string
  readonly checkpoint: DayCheckpoint
  readonly events: readonly { readonly id: string; readonly occurredAt: string }[]
}): SettledCalendar {
  const today = calendarDay(input.now.toISOString(), input.timeZone)
  const missedDays = input.checkpoint.lastSettledDay === null ? [] : missedCalendarDays(input.checkpoint.lastSettledDay, today)
  const buckets = bucketByDay(input.events, input.timeZone)
  const seen = [...buckets.values()].flat()
  if (new Set(seen).size !== seen.length) {
    throw new Error('同一记录被分进了两天')
  }
  return {
    today,
    missedDays,
    emptyDays: missedDays.filter((day) => (buckets.get(day)?.length ?? 0) === 0),
    buckets,
    checkpoint: { lastSettledDay: today },
  }
}

export function checkpointFromText(text: string | null): DayCheckpoint {
  if (text === null) {
    return { lastSettledDay: null }
  }
  const day = text.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { lastSettledDay: null }
  }
  return { lastSettledDay: day }
}

export function checkpointText(checkpoint: DayCheckpoint): string {
  return checkpoint.lastSettledDay ?? ''
}

export function missedCalendarDays(lastOpenDay: string, nextOpenDay: string): readonly string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastOpenDay) || !/^\d{4}-\d{2}-\d{2}$/.test(nextOpenDay) || lastOpenDay >= nextOpenDay) {
    return []
  }
  const days: string[] = []
  const cursor = new Date(`${lastOpenDay}T12:00:00.000Z`)
  const end = new Date(`${nextOpenDay}T12:00:00.000Z`)
  cursor.setUTCDate(cursor.getUTCDate() + 1)
  while (cursor.getTime() < end.getTime()) {
    days.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return days
}
