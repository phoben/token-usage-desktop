import type BetterSqlite3 from 'better-sqlite3'

export type SourceCheckpoint = {
  readonly toolId: string
  readonly pathHash: string
  readonly size: number
  readonly mtimeMs: number
  readonly parserVersion: number
  readonly complete: boolean
  readonly failCount?: number
}

export type CheckpointStore = {
  get(toolId: string, pathHash: string): SourceCheckpoint | null
  save(checkpoint: SourceCheckpoint): void
}

type SqliteDatabase = BetterSqlite3.Database

type CheckpointRow = {
  size_bytes: number
  mtime_ms: number
  parser_version: number
  complete: number
  fail_count: number
}

export function createMemoryCheckpointStore(): CheckpointStore {
  const rows = new Map<string, SourceCheckpoint>()
  return {
    get(toolId, pathHash) {
      return rows.get(key(toolId, pathHash)) ?? null
    },
    save(checkpoint) {
      rows.set(key(checkpoint.toolId, checkpoint.pathHash), checkpoint)
    },
  }
}

export function createSqliteCheckpointStore(db: SqliteDatabase): CheckpointStore {
  const read = db.prepare(
    `SELECT size_bytes, mtime_ms, parser_version, complete, fail_count
     FROM source_files
     WHERE tool_id = ? AND path_hash = ?`,
  )
  const write = db.prepare(
    `INSERT INTO source_files (tool_id, path_hash, size_bytes, mtime_ms, parser_version, complete, fail_count)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tool_id, path_hash) DO UPDATE SET
       size_bytes = excluded.size_bytes,
       mtime_ms = excluded.mtime_ms,
       parser_version = excluded.parser_version,
       complete = excluded.complete,
       fail_count = excluded.fail_count`,
  )
  return {
    get(toolId, pathHash) {
      const row: unknown = read.get(toolId, pathHash)
      if (!isCheckpointRow(row)) {
        return null
      }
      return {
        toolId,
        pathHash,
        size: row.size_bytes,
        mtimeMs: row.mtime_ms,
        parserVersion: row.parser_version,
        complete: row.complete === 1,
        failCount: row.fail_count,
      }
    },
    save(checkpoint) {
      write.run(
        checkpoint.toolId,
        checkpoint.pathHash,
        checkpoint.size,
        checkpoint.mtimeMs,
        checkpoint.parserVersion,
        checkpoint.complete ? 1 : 0,
        checkpoint.failCount ?? 0,
      )
    },
  }
}

function key(toolId: string, pathHash: string): string {
  return `${toolId}\0${pathHash}`
}

function isCheckpointRow(value: unknown): value is CheckpointRow {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const row = value as Record<string, unknown>
  return (
    typeof row.size_bytes === 'number' &&
    typeof row.mtime_ms === 'number' &&
    typeof row.parser_version === 'number' &&
    typeof row.complete === 'number' &&
    typeof row.fail_count === 'number'
  )
}
