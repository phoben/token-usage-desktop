import type { BackfillProgress } from '../../../shared/contracts/backfill-progress'
import { deriveLedgerStatus, type LedgerStatus } from '../../../shared/contracts/ledger-status'
import type { ScanActivity } from '../../../shared/contracts/scan-activity'

export type LedgerStatusTracker = {
  setActivity(activity: ScanActivity): void
  setBackfill(backfill: BackfillProgress): void
  beginReading(): void
  endReading(): void
  snapshot(): LedgerStatus
}

export function createLedgerStatusTracker(notify: (status: LedgerStatus) => void): LedgerStatusTracker {
  let activity: ScanActivity = 'idle'
  let backfill: BackfillProgress | null = null
  let reading = 0

  function publish(): void {
    notify(
      deriveLedgerStatus({
        activity,
        backfill,
        reading: reading > 0,
      }),
    )
  }

  publish()

  return {
    setActivity(next) {
      activity = next
      publish()
    },
    setBackfill(next) {
      backfill = next
      publish()
    },
    beginReading() {
      reading += 1
      publish()
    },
    endReading() {
      reading = Math.max(0, reading - 1)
      publish()
    },
    snapshot() {
      return deriveLedgerStatus({
        activity,
        backfill,
        reading: reading > 0,
      })
    },
  }
}