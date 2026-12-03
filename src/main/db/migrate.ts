import type BetterSqlite3 from 'better-sqlite3'

export type SqlMigration = {
  readonly version: string
  readonly sql: string
}

type SqliteDatabase = BetterSqlite3.Database

const ledgerSql = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY NOT NULL,
  applied_at TEXT NOT NULL
)`

export function migrate(db: SqliteDatabase, migrations: readonly SqlMigration[]): void {
  assertOrdered(migrations)
  db.exec(ledgerSql)

  const existing = new Set(readVersions(db))
  const insert = db.prepare(
    'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
  )

  for (const migration of migrations) {
    if (existing.has(migration.version)) {
      continue
    }
    const appliedAt = new Date().toISOString()
    const apply = db.transaction(() => {
      db.exec(migration.sql)
      insert.run(migration.version, appliedAt)
    })
    apply()
    existing.add(migration.version)
  }
}

function assertOrdered(migrations: readonly SqlMigration[]): void {
  let previous: string | null = null
  const seen = new Set<string>()
  for (const migration of migrations) {
    if (migration.version.length === 0) {
      throw new Error('迁移版本不能为空')
    }
    if (seen.has(migration.version)) {
      throw new Error(`迁移版本重复: ${migration.version}`)
    }
    if (previous !== null && migration.version <= previous) {
      throw new Error(`迁移版本必须递增: ${migration.version}`)
    }
    seen.add(migration.version)
    previous = migration.version
  }
}

function readVersions(db: SqliteDatabase): string[] {
  const rows = db.prepare('SELECT version FROM schema_migrations').all()
  return rows.map((row) => {
    if (typeof row !== 'object' || row === null || !('version' in row)) {
      throw new Error('迁移记录版本无效')
    }
    const version = row.version
    if (typeof version !== 'string') {
      throw new Error('迁移记录版本无效')
    }
    return version
  })
}
