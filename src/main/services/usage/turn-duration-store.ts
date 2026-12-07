import type BetterSqlite3 from 'better-sqlite3'
import type { TurnDurationStore } from './apply-turn-duration'
import { statDay } from './aggregate'
import type { StoredTurnDuration } from './turn-duration'
import { known, unsupportedMetric, unknownMetric, type Metric } from './metric'

type SqliteDatabase = BetterSqlite3.Database

type DurationRow = {
  tool_id: string
  source_id: string
  turn_key: string
  session_key: string
  ended_at: string
  model: string | null
  duration_state: string
  duration_ms: number | null
  revision: number | null
}

const durationColumns =
  'tool_id, source_id, turn_key, session_key, ended_at, model, duration_state, duration_ms, revision'

export function readStoredTurnDurations(db: SqliteDatabase): StoredTurnDuration[] {
  const rows = db
    .prepare(
      `SELECT ${durationColumns}
       FROM turn_durations
       ORDER BY ended_at, tool_id, source_id, turn_key`,
    )
    .all()
  return rows.map((row) => toRecord(row))
}

export function readStoredTurnDurationsForDays(db: SqliteDatabase, days: readonly string[]): StoredTurnDuration[] {
  if (days.length === 0) {
    return []
  }
  const placeholders = days.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `SELECT ${durationColumns}
       FROM turn_durations
       WHERE ended_stat_day IN (${placeholders})
       ORDER BY ended_at, tool_id, source_id, turn_key`,
    )
    .all(...days)
  return rows.map((row) => toRecord(row))
}

export function createSqliteTurnDurationStore(db: SqliteDatabase, timeZone: string): TurnDurationStore {
  const read = db.prepare(
    `SELECT tool_id, source_id, turn_key, session_key, ended_at, model, duration_state, duration_ms, revision
     FROM turn_durations
     WHERE tool_id = ? AND source_id = ? AND turn_key = ?`,
  )
  const insert = db.prepare(
    `INSERT INTO turn_durations (
       tool_id, source_id, turn_key, session_key, ended_at, ended_stat_day, model, duration_state, duration_ms, revision
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const update = db.prepare(
    `UPDATE turn_durations
     SET session_key = ?, ended_at = ?, ended_stat_day = ?, model = ?, duration_state = ?, duration_ms = ?, revision = ?
     WHERE tool_id = ? AND source_id = ? AND turn_key = ?`,
  )
  return {
    get(record) {
      const row = read.get(record.toolId, record.sourceId, record.turnKey)
      return row === undefined ? undefined : toRecord(row)
    },
    insert(record) {
      const values = bind(record, timeZone)
      insert.run(
        values.toolId,
        values.sourceId,
        values.turnKey,
        values.sessionKey,
        values.endedAt,
        values.endedStatDay,
        values.model,
        values.durationState,
        values.durationMs,
        values.revision,
      )
    },
    replace(record) {
      const values = bind(record, timeZone)
      update.run(
        values.sessionKey,
        values.endedAt,
        values.endedStatDay,
        values.model,
        values.durationState,
        values.durationMs,
        values.revision,
        values.toolId,
        values.sourceId,
        values.turnKey,
      )
    },
  }
}

function bind(
  record: StoredTurnDuration,
  timeZone: string,
): {
  toolId: string
  sourceId: string
  turnKey: string
  sessionKey: string
  endedAt: string
  endedStatDay: string
  model: string | null
  durationState: string
  durationMs: number | null
  revision: number | null
} {
  return {
    toolId: record.toolId,
    sourceId: record.sourceId,
    turnKey: record.turnKey,
    sessionKey: record.sessionKey,
    endedAt: record.endedAt,
    endedStatDay: statDay(record.endedAt, timeZone),
    model: record.model,
    durationState: record.duration.state,
    durationMs: record.duration.state === 'known' ? record.duration.value : null,
    revision: record.revision,
  }
}

function toRecord(row: unknown): StoredTurnDuration {
  if (!isRow(row)) {
    throw new Error('回合耗时无法读取')
  }
  return {
    toolId: row.tool_id,
    sourceId: row.source_id,
    turnKey: row.turn_key,
    sessionKey: row.session_key,
    endedAt: row.ended_at,
    model: row.model,
    revision: row.revision,
    duration: toMetric(row.duration_state, row.duration_ms),
  }
}

function toMetric(state: string, value: number | null): Metric {
  if (state === 'known') {
    if (value === null || !Number.isInteger(value) || value < 0) {
      throw new Error('回合耗时数值无效')
    }
    return known(value)
  }
  if (state === 'unknown') {
    return unknownMetric
  }
  if (state === 'unsupported') {
    return unsupportedMetric
  }
  throw new Error('回合耗时状态无效')
}

function isRow(value: unknown): value is DurationRow {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const row = value as DurationRow
  return (
    typeof row.tool_id === 'string' &&
    typeof row.source_id === 'string' &&
    typeof row.turn_key === 'string' &&
    typeof row.session_key === 'string' &&
    typeof row.ended_at === 'string' &&
    (row.model === null || typeof row.model === 'string') &&
    typeof row.duration_state === 'string' &&
    (row.duration_ms === null || Number.isInteger(row.duration_ms)) &&
    (row.revision === null || Number.isInteger(row.revision))
  )
}