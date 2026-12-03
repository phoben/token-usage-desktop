import type { Metric } from './metric'

export type UsageComponents = {
  readonly uncachedInput: Metric
  readonly cacheRead: Metric
  readonly cacheWrite: Metric
  readonly output: Metric
}

export type CanonicalEvent = {
  readonly toolId: string
  readonly sourceId: string
  readonly eventKey: string
  readonly occurredAt: string
  readonly model: string | null
  readonly revision: number | null
  readonly usage: UsageComponents
}

export type StoredEvent = CanonicalEvent

export function eventIdentity(event: Pick<CanonicalEvent, 'toolId' | 'sourceId' | 'eventKey'>): string {
  return `${event.toolId}\u0000${event.sourceId}\u0000${event.eventKey}`
}
