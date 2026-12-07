import { calendarDaySpan, enumerateCalendarDays, shiftCalendarDay } from '../../../shared/calendar-day'
import type { ReportQuery } from '../../../shared/contracts/usage-report'

const minTrendDays = 14

export function reportDaysForQuery(query: ReportQuery): readonly string[] {
  const trend = trendWindow(query)
  const days = new Set<string>(enumerateCalendarDays(query.startDay, query.endDay))
  days.add(query.today)
  for (const day of enumerateCalendarDays(trend.startDay, trend.endDay)) {
    days.add(day)
  }
  return [...days].sort()
}

function trendWindow(query: ReportQuery): { readonly startDay: string; readonly endDay: string } {
  if (calendarDaySpan(query.startDay, query.endDay) >= 2) {
    return { startDay: query.startDay, endDay: query.endDay }
  }
  return {
    startDay: shiftCalendarDay(query.endDay, -(minTrendDays - 1)),
    endDay: query.endDay,
  }
}