import dayjs, { type Dayjs } from 'dayjs'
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

export function rangeIncludesSample(start: Dayjs, end: Dayjs): boolean {
  const sample = sampleDay.startOf('day')
  return !sample.isBefore(start.startOf('day')) && !sample.isAfter(end.startOf('day'))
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

export function presetRanges(): { label: string; value: [Dayjs, Dayjs] }[] {
  return [
    { label: '今天', value: [sampleDay, sampleDay] },
    { label: '昨天', value: [sampleDay.subtract(1, 'day'), sampleDay.subtract(1, 'day')] },
    { label: '近 7 天', value: [sampleDay.subtract(6, 'day'), sampleDay] },
    { label: '近 30 天', value: [sampleDay.subtract(29, 'day'), sampleDay] },
    { label: '本月', value: [sampleDay.startOf('month'), sampleDay] },
  ]
}
