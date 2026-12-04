import { backfillHasPending, isBackfillProgress, overallBackfillRatio, type BackfillProgress } from './backfill-progress'
import type { ScanActivity } from './scan-activity'

export type LedgerStatus = {
  readonly label: string
  readonly busy: boolean
  readonly backfill: BackfillProgress | null
}

export type LedgerStatusInput = {
  readonly activity: ScanActivity
  readonly backfill: BackfillProgress | null
  readonly reading: boolean
}

export function deriveLedgerStatus(input: LedgerStatusInput): LedgerStatus {
  const backfillPending = input.backfill !== null && backfillHasPending(input.backfill)
  const backfillPercent =
    backfillPending && input.backfill !== null ? Math.round(overallBackfillRatio(input.backfill.tools) * 100) : null

  if (input.activity === 'scanning') {
    return { label: '正在扫描', busy: true, backfill: input.backfill }
  }
  if (input.activity === 'writing') {
    return { label: '正在写入', busy: true, backfill: input.backfill }
  }
  if (input.reading) {
    return { label: '正在读取账本', busy: true, backfill: input.backfill }
  }
  if (backfillPending) {
    return {
      label: backfillPercent === null ? '正在建立账本' : `正在建立账本 ${String(backfillPercent)}%`,
      busy: true,
      backfill: input.backfill,
    }
  }
  return { label: '已是最新', busy: false, backfill: input.backfill }
}

export function isLedgerStatus(value: unknown): value is LedgerStatus {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.label === 'string' &&
    typeof record.busy === 'boolean' &&
    (record.backfill === null || isBackfillProgress(record.backfill))
  )
}