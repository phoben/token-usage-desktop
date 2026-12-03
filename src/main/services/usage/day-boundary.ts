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
