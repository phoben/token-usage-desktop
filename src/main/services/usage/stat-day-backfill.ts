import type BetterSqlite3 from 'better-sqlite3'
import { calendarDay } from '../../../shared/calendar-day'

type SqliteDatabase = BetterSqlite3.Database

export function backfillStatDays(database: SqliteDatabase, timeZone: string): void {
  backfillUsageEventStatDays(database, timeZone)
  backfillTurnDurationStatDays(database, timeZone)
}

function backfillUsageEventStatDays(database: SqliteDatabase, timeZone: string): void {
  const selectNull = database.prepare(
    'SELECT tool_id, source_id, event_key, occurred_at FROM usage_events WHERE stat_day IS NULL',
  )
  const update = database.prepare(
    'UPDATE usage_events SET stat_day = ? WHERE tool_id = ? AND source_id = ? AND event_key = ?',
  )
  const work = database.transaction(() => {
    for (const row of selectNull.all()) {
      if (!isEventRow(row)) {
        continue
      }
      update.run(calendarDay(row.occurred_at, timeZone), row.tool_id, row.source_id, row.event_key)
    }
  })
  work()
}

function backfillTurnDurationStatDays(database: SqliteDatabase, timeZone: string): void {
  const selectNull = database.prepare(
    'SELECT tool_id, source_id, turn_key, ended_at FROM turn_durations WHERE ended_stat_day IS NULL',
  )
  const update = database.prepare(
    'UPDATE turn_durations SET ended_stat_day = ? WHERE tool_id = ? AND source_id = ? AND turn_key = ?',
  )
  const work = database.transaction(() => {
    for (const row of selectNull.all()) {
      if (!isTurnRow(row)) {
        continue
      }
      update.run(calendarDay(row.ended_at, timeZone), row.tool_id, row.source_id, row.turn_key)
    }
  })
  work()
}

function isEventRow(row: unknown): row is { tool_id: string; source_id: string; event_key: string; occurred_at: string } {
  if (typeof row !== 'object' || row === null) {
    return false
  }
  const record = row as Record<string, unknown>
  return (
    typeof record.tool_id === 'string' &&
    typeof record.source_id === 'string' &&
    typeof record.event_key === 'string' &&
    typeof record.occurred_at === 'string'
  )
}

function isTurnRow(row: unknown): row is { tool_id: string; source_id: string; turn_key: string; ended_at: string } {
  if (typeof row !== 'object' || row === null) {
    return false
  }
  const record = row as Record<string, unknown>
  return (
    typeof record.tool_id === 'string' &&
    typeof record.source_id === 'string' &&
    typeof record.turn_key === 'string' &&
    typeof record.ended_at === 'string'
  )
}