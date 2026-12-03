import { eventIdentity, type StoredEvent } from './event'
import type { EventStore } from './apply'

export function createMemoryEventStore(): EventStore & { readonly events: () => readonly StoredEvent[] } {
  const rows = new Map<string, StoredEvent>()
  return {
    get(event) {
      return rows.get(eventIdentity(event))
    },
    insert(event) {
      rows.set(eventIdentity(event), event)
    },
    replace(event) {
      rows.set(eventIdentity(event), event)
    },
    events() {
      return [...rows.values()]
    },
  }
}
