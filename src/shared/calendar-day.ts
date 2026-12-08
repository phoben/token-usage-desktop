const formatters = new Map<string, Intl.DateTimeFormat>()

export function calendarDay(occurredAt: string, timeZone: string): string {
  const date = new Date(occurredAt)
  if (Number.isNaN(date.getTime())) {
    throw new Error('发生时间无效')
  }
  let formatter = formatters.get(timeZone)
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
      formatters.set(timeZone, formatter)
    } catch {
      throw new Error('统计时区无效')
    }
  }
  return formatter.format(date)
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/

export function assertCalendarDay(day: string): void {
  parseCalendarDay(day)
}

export function shiftCalendarDay(day: string, delta: number): string {
  const { year, month, date } = parseCalendarDay(day)
  const shifted = new Date(Date.UTC(year, month - 1, date))
  shifted.setUTCDate(shifted.getUTCDate() + delta)
  return shifted.toISOString().slice(0, 10)
}

export function enumerateCalendarDays(startDay: string, endDay: string): readonly string[] {
  assertCalendarDay(startDay)
  assertCalendarDay(endDay)
  if (startDay > endDay) {
    throw new Error('统计日期范围无效')
  }
  const days: string[] = []
  let current = startDay
  while (current <= endDay) {
    days.push(current)
    current = shiftCalendarDay(current, 1)
  }
  return days
}

/** Inclusive day count. Inverted ranges return 0 so render paths can stay throw-free. */
export function calendarDaySpan(startDay: string, endDay: string): number {
  const start = parseCalendarDay(startDay)
  const end = parseCalendarDay(endDay)
  const startUtc = Date.UTC(start.year, start.month - 1, start.date)
  const endUtc = Date.UTC(end.year, end.month - 1, end.date)
  if (endUtc < startUtc) {
    return 0
  }
  return Math.floor((endUtc - startUtc) / 86_400_000) + 1
}

function parseCalendarDay(day: string): { readonly year: number; readonly month: number; readonly date: number } {
  if (!dayPattern.test(day)) {
    throw new Error('统计日期无效')
  }
  const [yearText, monthText, dateText] = day.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const date = Number(dateText)
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(date)) {
    throw new Error('统计日期无效')
  }
  return { year, month, date }
}
