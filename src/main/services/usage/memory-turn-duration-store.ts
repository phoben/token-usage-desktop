import type { TurnDurationStore } from './apply-turn-duration'
import type { CanonicalTurnDuration, StoredTurnDuration } from './turn-duration'

function identity(record: Pick<CanonicalTurnDuration, 'toolId' | 'sourceId' | 'turnKey'>): string {
  return `${record.toolId}\u0000${record.sourceId}\u0000${record.turnKey}`
}

export function createMemoryTurnDurationStore(): TurnDurationStore & {
  readonly records: () => readonly StoredTurnDuration[]
} {
  const rows = new Map<string, StoredTurnDuration>()
  return {
    get(record) {
      return rows.get(identity(record))
    },
    insert(record) {
      rows.set(identity(record), record)
    },
    replace(record) {
      rows.set(identity(record), record)
    },
    records() {
      return [...rows.values()]
    },
  }
}