import type { CanonicalTurnDuration, StoredTurnDuration } from './turn-duration'

export type TurnDurationStore = {
  get(record: Pick<CanonicalTurnDuration, 'toolId' | 'sourceId' | 'turnKey'>): StoredTurnDuration | undefined
  insert(record: StoredTurnDuration): void
  replace(record: StoredTurnDuration): void
}

export type ApplyTurnDurationResult = {
  readonly inserted: number
  readonly replaced: number
  readonly ignored: number
}

export function applyTurnDurations(store: TurnDurationStore, records: readonly CanonicalTurnDuration[]): ApplyTurnDurationResult {
  let inserted = 0
  let replaced = 0
  let ignored = 0
  for (const record of records) {
    assertRecord(record)
    const existing = store.get(record)
    if (existing === undefined) {
      store.insert(record)
      inserted += 1
      continue
    }
    if (isNewerRevision(existing.revision, record.revision)) {
      store.replace(record)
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

function assertRecord(record: CanonicalTurnDuration): void {
  if (record.toolId.length === 0 || record.sourceId.length === 0 || record.turnKey.length === 0) {
    throw new Error('回合耗时缺少身份')
  }
  if (record.sessionKey.length === 0) {
    throw new Error('回合耗时缺少会话')
  }
  if (Number.isNaN(new Date(record.endedAt).getTime())) {
    throw new Error('回合结束时间无效')
  }
  if (record.revision !== null && (!Number.isInteger(record.revision) || record.revision < 0)) {
    throw new Error('回合耗时修订号无效')
  }
}