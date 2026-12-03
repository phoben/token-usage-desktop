import { calendarDay } from '@shared/calendar-day'
import type { DateKey } from './types'

export type ReportViewContext = {
  readonly key: DateKey
  readonly projectFilter: string
  readonly toolFilter: string
  readonly modelFilter: string
  readonly expandedKeys: readonly string[]
  readonly startDay: string
  readonly endDay: string
}

export function retainReportContext(
  current: ReportViewContext,
  next: { readonly now: Date; readonly timeZone: string },
): ReportViewContext & { readonly today: string } {
  const today = calendarDay(next.now.toISOString(), next.timeZone)
  const followingToday = current.key === 'today'
  return {
    key: current.key,
    projectFilter: current.projectFilter,
    toolFilter: current.toolFilter,
    modelFilter: current.modelFilter,
    expandedKeys: [...current.expandedKeys],
    startDay: followingToday ? today : current.startDay,
    endDay: followingToday ? today : current.endDay,
    today,
  }
}
