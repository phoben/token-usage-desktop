import type { LedgerRecord, LedgerView, UsageTotals } from './types'

export function shareLedgerView(previous: LedgerView | null, next: LedgerView): LedgerView {
  const records = shareRecords(previous?.records ?? [], next.records)
  const totals = shareTotals(previous?.totals ?? null, next.totals)
  if (
    previous !== null &&
    previous.records === records &&
    previous.totals === totals &&
    previous.pendingInScope === next.pendingInScope &&
    previous.ledgerTitle === next.ledgerTitle &&
    previous.firstColumnTitle === next.firstColumnTitle &&
    previous.totalLabel === next.totalLabel &&
    previous.exclusionNote === next.exclusionNote &&
    previous.reportMessage === next.reportMessage &&
    previous.emptyMessage === next.emptyMessage
  ) {
    return previous
  }
  return { ...next, records, totals }
}

function shareRecords(previous: readonly LedgerRecord[], next: readonly LedgerRecord[]): LedgerRecord[] {
  let unchanged = previous.length === next.length
  const shared = next.map((record, index) => {
    const match = previous.find((item) => item.key === record.key)
    const reused = match === undefined ? record : shareRecord(match, record)
    if (reused !== previous[index]) {
      unchanged = false
    }
    return reused
  })
  return unchanged ? (previous as LedgerRecord[]) : shared
}

function shareRecord(previous: LedgerRecord, next: LedgerRecord): LedgerRecord {
  const children = shareChildren(previous.children, next.children)
  if (children === previous.children && sameRow(previous, next)) {
    return previous
  }
  if (children === next.children) {
    return next
  }
  if (children === undefined) {
    const rest: LedgerRecord = { ...next }
    delete rest.children
    return rest
  }
  return { ...next, children }
}

function shareChildren(previous: LedgerRecord[] | undefined, next: LedgerRecord[] | undefined): LedgerRecord[] | undefined {
  if (previous === undefined && next === undefined) {
    return undefined
  }
  const shared = shareRecords(previous ?? [], next ?? [])
  if (previous !== undefined && shared === previous) {
    return previous
  }
  return shared
}

function sameRow(previous: LedgerRecord, next: LedgerRecord): boolean {
  return (
    previous.key === next.key &&
    previous.kind === next.kind &&
    previous.name === next.name &&
    previous.detail === next.detail &&
    previous.detailPlacement === next.detailPlacement &&
    previous.toolIcon === next.toolIcon &&
    previous.paddingLeft === next.paddingLeft &&
    sameTotals(previous.totals, next.totals)
  )
}

function shareTotals(previous: UsageTotals | null, next: UsageTotals | null): UsageTotals | null {
  if (sameTotals(previous, next)) {
    return previous
  }
  return next
}

function sameTotals(previous: UsageTotals | null, next: UsageTotals | null): boolean {
  if (previous === next) {
    return true
  }
  if (previous === null || next === null) {
    return false
  }
  return (
    previous.input === next.input &&
    previous.output === next.output &&
    previous.cache === next.cache &&
    previous.total === next.total &&
    previous.durationMs === next.durationMs &&
    previous.durationUnsupported === next.durationUnsupported
  )
}
