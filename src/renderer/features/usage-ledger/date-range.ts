import dayjs, { type Dayjs } from 'dayjs'
import { calendarDay } from '@shared/calendar-day'
import type { DateKey } from './types'

/** 演示数据只覆盖这一天。范围不含这一天时，页面应说明没有记录，而不是显示 0。 */
export const sampleDay = dayjs('2026-12-03')

export type DateSelection = {
  key: DateKey
  label: string
  start: Dayjs
  end: Dayjs
}

export const initialDateSelection: DateSelection = {
  key: 'today',
  label: '今天 · 12月3日',
  start: sampleDay,
  end: sampleDay,
}

/** 实时账本默认展示近 7 天（含今天）。 */
export function initialLiveDateSelection(zone: string, now: Date = new Date()): DateSelection {
  const today = dayjs(calendarDay(now.toISOString(), zone)).startOf('day')
  const start = today.subtract(6, 'day')
  return {
    ...describeLiveRange(start, today, today),
    start,
    end: today,
  }
}

export function rangeIncludesSample(start: Dayjs, end: Dayjs): boolean {
  const sample = sampleDay.startOf('day')
  return !sample.isBefore(start.startOf('day')) && !sample.isAfter(end.startOf('day'))
}

/** Calendar-day equality for range selection; ignores time-of-day differences. */
export function sameCalendarRange(leftStart: Dayjs, leftEnd: Dayjs, rightStart: Dayjs, rightEnd: Dayjs): boolean {
  return leftStart.isSame(rightStart, 'day') && leftEnd.isSame(rightEnd, 'day')
}

export function orderCalendarRange(start: Dayjs, end: Dayjs): { readonly start: Dayjs; readonly end: Dayjs } {
  if (start.isAfter(end, 'day')) {
    return { start: end.startOf('day'), end: start.startOf('day') }
  }
  return { start: start.startOf('day'), end: end.startOf('day') }
}

export function describeRange(start: Dayjs, end: Dayjs): Pick<DateSelection, 'key' | 'label'> {
  const first = start.startOf('day')
  const last = end.startOf('day')
  if (first.isSame(sampleDay, 'day') && last.isSame(sampleDay, 'day')) {
    return { key: 'today', label: '今天 · 12月3日' }
  }
  const yesterday = sampleDay.subtract(1, 'day')
  if (first.isSame(yesterday, 'day') && last.isSame(yesterday, 'day')) {
    return { key: 'yesterday', label: '昨天 · 12月2日' }
  }
  if (first.isSame(sampleDay.subtract(6, 'day'), 'day') && last.isSame(sampleDay, 'day')) {
    return { key: 'week', label: '近 7 天' }
  }
  if (first.isSame(sampleDay.subtract(29, 'day'), 'day') && last.isSame(sampleDay, 'day')) {
    return { key: 'month', label: '近 30 天' }
  }
  if (first.isSame(sampleDay.startOf('month'), 'day') && last.isSame(sampleDay, 'day')) {
    return { key: 'calendar-month', label: '本月' }
  }
  const short = (value: Dayjs): string => `${value.month() + 1}月${value.date()}日`
  return {
    key: 'custom',
    label: first.isSame(last, 'day') ? short(first) : `${short(first)} — ${short(last)}`,
  }
}

export function presetRanges(today: Dayjs = sampleDay): { label: string; value: [Dayjs, Dayjs] }[] {
  const current = today.startOf('day')
  return [
    { label: '今天', value: [current, current] },
    { label: '昨天', value: [current.subtract(1, 'day'), current.subtract(1, 'day')] },
    { label: '近 7 天', value: [current.subtract(6, 'day'), current] },
    { label: '近 30 天', value: [current.subtract(29, 'day'), current] },
    { label: '本月', value: [current.startOf('month'), current] },
  ]
}

export function describeLiveRange(start: Dayjs, end: Dayjs, today: Dayjs): Pick<DateSelection, 'key' | 'label'> {
  const first = start.startOf('day')
  const last = end.startOf('day')
  const current = today.startOf('day')
  if (first.isSame(current, 'day') && last.isSame(current, 'day')) {
    return { key: 'today', label: `今天 · ${formatDay(current)}` }
  }
  const yesterday = current.subtract(1, 'day')
  if (first.isSame(yesterday, 'day') && last.isSame(yesterday, 'day')) {
    return { key: 'yesterday', label: `昨天 · ${formatDay(yesterday)}` }
  }
  if (first.isSame(current.subtract(6, 'day'), 'day') && last.isSame(current, 'day')) {
    return { key: 'week', label: '近 7 天' }
  }
  if (first.isSame(current.subtract(29, 'day'), 'day') && last.isSame(current, 'day')) {
    return { key: 'month', label: '近 30 天' }
  }
  if (first.isSame(current.startOf('month'), 'day') && last.isSame(current, 'day')) {
    return { key: 'calendar-month', label: '本月' }
  }
  return {
    key: 'custom',
    label: first.isSame(last, 'day') ? formatDay(first) : `${formatDay(first)} — ${formatDay(last)}`,
  }
}

function formatDay(value: Dayjs): string {
  return `${value.month() + 1}月${value.date()}日`
}
