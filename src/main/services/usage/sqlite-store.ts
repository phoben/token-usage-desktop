import type BetterSqlite3 from 'better-sqlite3'
import type { EventStore } from './apply'
import { statDay } from './aggregate'
import { eventIdentity, type StoredEvent } from './event'
import { metricValue, type Metric } from './metric'

type SqliteDatabase = BetterSqlite3.Database

type UsageRow = {
  tool_id: string
  source_id: string
  event_key: string
  occurred_at: string
  model: string | null
  revision: number | null
  uncached_input_state: string
  uncached_input_value: number | null
  cache_read_state: string
  cache_read_value: number | null
  cache_write_state: string
  cache_write_value: number | null
  output_state: string
  output_value: number | null
}

const usageColumns = `tool_id, source_id, event_key, occurred_at, model, revision,
              uncached_input_state, uncached_input_value,
              cache_read_state, cache_read_value,
              cache_write_state, cache_write_value,
              output_state, output_value`

export function readEventTimes(db: SqliteDatabase): { id: string; occurredAt: string }[] {
  const rows = db.prepare('SELECT tool_id, source_id, event_key, occurred_at FROM usage_events').all()
  return rows.map((row) => {
    if (!isTimeRow(row)) {
      throw new Error('用量事件发生时间无法读取')
    }
    return {
      id: eventIdentity({ toolId: row.tool_id, sourceId: row.source_id, eventKey: row.event_key }),
      occurredAt: row.occurred_at,
    }
  })
}

export function readStoredEvents(db: SqliteDatabase): StoredEvent[] {
  const rows = db
    .prepare(
      `SELECT ${usageColumns}
       FROM usage_events
       ORDER BY occurred_at, tool_id, source_id, event_key`,
    )
    .all()
  return rows.map((row) => toEvent(row))
}

export function readStoredEventsForDays(db: SqliteDatabase, days: readonly string[]): StoredEvent[] {
  if (days.length === 0) {
    return []
  }
  const placeholders = days.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `SELECT ${usageColumns}
       FROM usage_events
       WHERE stat_day IN (${placeholders})
       ORDER BY occurred_at, tool_id, source_id, event_key`,
    )
    .all(...days)
  return rows.map((row) => toEvent(row))
}

export function createSqliteEventStore(db: SqliteDatabase, timeZone: string): EventStore {
  const read = db.prepare(
    `SELECT ${usageColumns}
     FROM usage_events
     WHERE tool_id = ? AND source_id = ? AND event_key = ?`,
  )
  const insert = db.prepare(
    `INSERT INTO usage_events (
       tool_id, source_id, event_key, occurred_at, stat_day, model, revision,
       uncached_input_state, uncached_input_value,
       cache_read_state, cache_read_value,
       cache_write_state, cache_write_value,
       output_state, output_value
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const update = db.prepare(
    `UPDATE usage_events
     SET occurred_at = ?, stat_day = ?, model = ?, revision = ?,
         uncached_input_state = ?, uncached_input_value = ?,
         cache_read_state = ?, cache_read_value = ?,
         cache_write_state = ?, cache_write_value = ?,
         output_state = ?, output_value = ?
     WHERE tool_id = ? AND source_id = ? AND event_key = ?`,
  )

  return {
    get(event) {
      const row = read.get(event.toolId, event.sourceId, event.eventKey)
      return row === undefined ? undefined : toEvent(row)
    },
    insert(event) {
      const values = bind(event, timeZone)
      insert.run(...values)
    },
    replace(event) {
      const values = bind(event, timeZone)
      update.run(
        values[3],
        values[4],
        values[5],
        values[6],
        values[7],
        values[8],
        values[9],
        values[10],
        values[11],
        values[12],
        values[13],
        values[14],
        values[0],
        values[1],
        values[2],
      )
    },
  }
}

function bind(event: StoredEvent, timeZone: string): readonly (string | number | null)[] {
  return [
    event.toolId,
    event.sourceId,
    event.eventKey,
    event.occurredAt,
    statDay(event.occurredAt, timeZone),
    event.model,
    event.revision,
    event.usage.uncachedInput.state,
    metricValue(event.usage.uncachedInput),
    event.usage.cacheRead.state,
    metricValue(event.usage.cacheRead),
    event.usage.cacheWrite.state,
    metricValue(event.usage.cacheWrite),
    event.usage.output.state,
    metricValue(event.usage.output),
  ]
}

function toEvent(row: unknown): StoredEvent {
  if (!isUsageRow(row)) {
    throw new Error('用量记录无效')
  }
  return {
    toolId: row.tool_id,
    sourceId: row.source_id,
    eventKey: row.event_key,
    occurredAt: row.occurred_at,
    model: row.model,
    revision: row.revision,
    usage: {
      uncachedInput: toMetric(row.uncached_input_state, row.uncached_input_value),
      cacheRead: toMetric(row.cache_read_state, row.cache_read_value),
      cacheWrite: toMetric(row.cache_write_state, row.cache_write_value),
      output: toMetric(row.output_state, row.output_value),
    },
  }
}

function toMetric(state: string, value: number | null): Metric {
  if (state === 'known' && value !== null) {
    return { state: 'known', value }
  }
  if (state === 'unknown' && value === null) {
    return { state: 'unknown' }
  }
  if (state === 'unsupported' && value === null) {
    return { state: 'unsupported' }
  }
  throw new Error('用量指标无效')
}

function isTimeRow(row: unknown): row is { tool_id: string; source_id: string; event_key: string; occurred_at: string } {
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

function isUsageRow(row: unknown): row is UsageRow {
  if (typeof row !== 'object' || row === null) {
    return false
  }
  const record = row as Record<string, unknown>
  return (
    typeof record.tool_id === 'string' &&
    typeof record.source_id === 'string' &&
    typeof record.event_key === 'string' &&
    typeof record.occurred_at === 'string' &&
    (record.model === null || typeof record.model === 'string') &&
    (record.revision === null || typeof record.revision === 'number') &&
    typeof record.uncached_input_state === 'string' &&
    (record.uncached_input_value === null || typeof record.uncached_input_value === 'number') &&
    typeof record.cache_read_state === 'string' &&
    (record.cache_read_value === null || typeof record.cache_read_value === 'number') &&
    typeof record.cache_write_state === 'string' &&
    (record.cache_write_value === null || typeof record.cache_write_value === 'number') &&
    typeof record.output_state === 'string' &&
    (record.output_value === null || typeof record.output_value === 'number')
  )
}