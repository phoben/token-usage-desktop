import { account, type BookedUsage } from './account'
import type { StoredEvent } from './event'
import { sumApplicable, unknownMetric, type Metric } from './metric'

export type AggregateQuery = {
  readonly toolId: string | null
  readonly day: string | null
  readonly timeZone: string
}

export function statDay(occurredAt: string, timeZone: string): string {
  const date = new Date(occurredAt)
  if (Number.isNaN(date.getTime())) {
    throw new Error('发生时间无效')
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function aggregate(events: readonly StoredEvent[], query: AggregateQuery): BookedUsage {
  const selected = events.filter((event) => {
    if (query.toolId !== null && event.toolId !== query.toolId) {
      return false
    }
    if (query.day !== null && statDay(event.occurredAt, query.timeZone) !== query.day) {
      return false
    }
    return true
  })
  return combine(selected.map((event) => account(event.usage)))
}

function combine(items: readonly BookedUsage[]): BookedUsage {
  if (items.length === 0) {
    return {
      input: unknownMetric,
      output: unknownMetric,
      cache: unknownMetric,
      total: unknownMetric,
      incomplete: false,
      knownInputSubtotal: null,
    }
  }
  return {
    input: sumField(items, 'input'),
    output: sumField(items, 'output'),
    cache: sumField(items, 'cache'),
    total: sumField(items, 'total'),
    incomplete: items.some((item) => item.incomplete),
    knownInputSubtotal: sumKnownSubtotals(items),
  }
}

function sumField(items: readonly BookedUsage[], field: 'input' | 'output' | 'cache' | 'total'): Metric {
  const parts = items.map((item) => item[field])
  if (parts.some((part) => part.state === 'unknown')) {
    return unknownMetric
  }
  return sumApplicable(parts)
}

function sumKnownSubtotals(items: readonly BookedUsage[]): number | null {
  let total = 0
  let saw = false
  for (const item of items) {
    if (item.knownInputSubtotal === null) {
      continue
    }
    saw = true
    total += item.knownInputSubtotal
  }
  return saw ? total : null
}
