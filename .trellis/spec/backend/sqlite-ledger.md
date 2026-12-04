# SQLite ledger

Executable contract for the local ledger. This repository does not use Drizzle, Zod, or `electron-store`. `database.md` in this folder is a template and is not the implementation.

Product rules stay in `docs/PRD.md`. This file says how to change the database without double-counting or rewriting published history.

## 1. Scope / Trigger

Use this when adding a table or column, changing what a parsed session means, or writing usage, sessions, or turn durations.

## 2. Signatures

```ts
export type SqlMigration = { readonly version: string; readonly sql: string }

export function migrate(db: Database, migrations: readonly SqlMigration[]): void
export function openLedgerDatabase(explicitPath?: string): Database
export function resolveDatabasePath(input: { userData: string; explicitPath?: string }): string
export const bundledMigrations: readonly SqlMigration[]
export const sessionParserVersion = 2
export function sessionKey(toolId: string, nativeId: string): string
```

`resolveDatabasePath` returns `explicitPath` when it is a non-empty string, otherwise `path.join(userData, 'ledger.sqlite')`.

`openLedgerDatabase` sets `foreign_keys = ON` and `journal_mode = WAL`, then calls `migrate(db, bundledMigrations)`.

Published versions, in order:

`0001_baseline`, `0002_usage_events`, `0003_project_assignment`, `0004_source_files`, `0005_repository_profile`, `0006_unassigned_suppressed`, `0007_event_sessions`, `0008_session_title`, `0009_turn_durations`, `0010_report_indexes`.

The next file is `src/main/db/migrations/0011_<name>.sql`. Import it in `src/main/db/bundled-migrations.ts` and append it to `bundledMigrations`. In `src/main/db/db-check.ts`, the bundled `schema_migrations` count becomes 11 and the one-shot probe version becomes `0012_probe` with count 12.

## 3. Contracts

`migrate` creates `schema_migrations(version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)` if needed. A version already present is skipped. A new version runs inside one transaction: `db.exec(sql)` then insert `version` and `applied_at` as `new Date().toISOString()`. Versions must be non-empty, unique, and strictly increasing by string order.

`event_sessions` primary key is `(tool_id, source_id, event_key)`. Columns: `session_key`, `started_at`, `title TEXT NOT NULL DEFAULT ''`. `session_key` is `sha256('session' || NUL || toolId || NUL || nativeId)` hex. Do not store the raw session id. `title` is the first real user line: skip text containing `<environment_context>` and lines that start with `<`, collapse whitespace, clip to 80 code points plus `…`. Empty title does not replace a stored non-empty title.

`turn_durations` primary key is `(tool_id, source_id, turn_key)`. `duration_state` is `known`, `unknown`, or `unsupported`. `duration_ms` is present only when state is `known`, and then it is `>= 0`. A known `0` is a real zero.

`sessionParserVersion` is `2`. Raise it only when a parsed file must be read again. That re-reads checkpoints. It does not delete rows.

One-time markers, file body is the version string:

| File under userData | Current body | Skip when |
| --- | --- | --- |
| `session-layer` | `2` | body is already `2` |
| `repository-profile` | `3` | body is already `3` |

Excluded directories are not a table. They are a JSON string array in `userData/excluded-directories`, at most 100 absolute directories after `compactDirectories`. A parent covers itself and its children. A child entry collapses into the parent. There is no `DELETE` of `usage_events` for a missing log or an excluded directory.

The running app keeps one SQLite connection, and that connection lives in `ledger-worker`. The window process only forwards queries, assignment, export bytes, and scan notices. `parse-worker` parses session files and posts each result straight to the ledger worker. Window checks still open their own database in-process. Do not open a second writer against `ledger.sqlite`.

`0010_report_indexes` adds `usage_events_occurred_at` and `turn_durations_ended_at`. Page totals still come from `buildUsageReport` on the ledger thread. Replace that with SQL only after the existing report fixtures match.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Empty or duplicate version, or a version not greater than the previous | `migrate` throws before applying SQL |
| Migration SQL throws | That version is not inserted; later versions do not run |
| `openLedgerDatabase` fails after open | The connection is closed and the error is rethrown |
| Excluded list is not a string array, or the file is missing | Read returns `[]` |
| More than 100 excluded directories | `compactDirectories` throws `排除目录过多`; read treats that as `[]` |
| Session line has no start time | `resolveSessionStamp` returns `null` and no session row is written |
| `turn_durations.duration_state = 'known'` with null or negative `duration_ms` | SQLite `CHECK` rejects the insert |

## 5. Good / Base / Bad Cases

- Good: add `0010_*.sql`, append it once, and update both db-check counts. Re-opening the same file does not change existing `applied_at`.
- Base: a database that already has `0001` through `0009` applies only a new `0010`.
- Bad: editing `0008_session_title.sql` or `0009_turn_durations.sql` in place. Installed databases already recorded those versions and will not re-run them.

## 6. Tests Required

- `pnpm test:db` asserts `schema_migrations` count 10 after `bundledMigrations`, the `event_sessions` and `turn_durations` column sets, the two `0010` indexes, and that probe `0011_probe` applies once and leaves count 11.
- `src/main/services/usage/session-identity.test.ts` asserts the context wrapper is skipped, a long title is 81 characters ending in `…`, and the raw id is absent from the stamp.
- `src/main/services/usage/report.test.ts` asserts an excluded directory leaves stored events out of projects, unassigned rows, and totals, and reports `omittedWorkspaces`.
- `src/main/excluded-directories.test.ts` asserts a directory covers its children and a child collapses into its parent.

## 7. Wrong vs Correct

#### Wrong

```ts
db.exec(readFileSync('0008_session_title.sql', 'utf8'))
db.prepare('DELETE FROM usage_events WHERE occurred_at < ?').run(cutoff)
```

#### Correct

```ts
export const bundledMigrations = [
  // ...0001 through 0008 unchanged
  { version: '0009_turn_durations', sql: turnDurations },
  { version: '0010_example', sql: example },
] as const
```

Raise `sessionParserVersion` only when old checkpoints must be parsed again. Hide excluded usage in the report; do not delete it.
