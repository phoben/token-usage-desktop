import type { CanonicalEvent, StoredEvent } from './event'

export type EventStore = {
  get(event: Pick<CanonicalEvent, 'toolId' | 'sourceId' | 'eventKey'>): StoredEvent | undefined
  insert(event: StoredEvent): void
  replace(event: StoredEvent): void
}

export type ApplyResult = {
  readonly inserted: number
  readonly replaced: number
  readonly ignored: number
}

export function applyEvents(store: EventStore, events: readonly CanonicalEvent[]): ApplyResult {
  let inserted = 0
  let replaced = 0
  let ignored = 0
  for (const event of events) {
    assertEvent(event)
    const existing = store.get(event)
    if (existing === undefined) {
      store.insert(event)
      inserted += 1
      continue
    }
    if (isNewerRevision(existing.revision, event.revision)) {
      store.replace(event)
      replaced += 1
      continue
    }
    ignored += 1
  }
  return { inserted, replaced, ignored }
}

function isNewerRevision(existing: number | null, incoming: number | null): boolean {
  if (existing === null || incoming === null) {
    return false
  }
  return incoming > existing
}

function assertEvent(event: CanonicalEvent): void {
  if (event.toolId.length === 0 || event.sourceId.length === 0 || event.eventKey.length === 0) {
    throw new Error('用量事件缺少身份')
  }
  if (Number.isNaN(new Date(event.occurredAt).getTime())) {
    throw new Error('用量事件发生时间无效')
  }
  if (event.revision !== null && (!Number.isInteger(event.revision) || event.revision < 0)) {
    throw new Error('用量事件修订号无效')
  }
}
