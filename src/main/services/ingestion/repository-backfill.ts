import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'
import { rememberRepository } from '../usage/apply-attribution'
import { copyKnownDirectoryLabels, publishDirectoryLabel } from '../usage/assignment-store'
import { readLeadingEvidence } from './sources/codex/identity'
import { sessionPathHash } from './session-scan'
import type { CheckpointStore } from './source-file-store'
import type { SourceAdapter } from './types'

const directoryLabelMarkerVersion = '3'

export async function backfillRepositoryProfiles(options: {
  readonly adapters: readonly SourceAdapter[]
  readonly database: BetterSqlite3.Database
  readonly checkpoints: CheckpointStore
  readonly markerPath: string
}): Promise<boolean> {
  const copied = copyKnownDirectoryLabels(options.database)
  if (readMarker(options.markerPath) === directoryLabelMarkerVersion) {
    return copied
  }
  const before = placeholderDirectoryCount(options.database)
  let failed = false
  for (const adapter of options.adapters) {
    const list = adapter.listSessionFiles
    if (list === undefined) {
      continue
    }
    let files: ReturnType<typeof list> = []
    try {
      files = list()
    } catch {
      continue
    }
    for (const file of files) {
      const saved = options.checkpoints.get(adapter.descriptor.toolId, sessionPathHash(file.path))
      if (saved === null || !saved.complete) {
        continue
      }
      await new Promise<void>((resolve) => {
        setImmediate(resolve)
      })
      try {
        const evidence = await readLeadingEvidence(file.path)
        if (evidence !== null) {
          publishDirectoryLabel(options.database, evidence.directoryKey, evidence.label)
          rememberRepository(options.database, evidence)
        }
      } catch {
        failed = true
      }
    }
  }
  if (!failed) {
    writeFileSync(options.markerPath, directoryLabelMarkerVersion, 'utf8')
  }
  return copied || placeholderDirectoryCount(options.database) < before
}

function placeholderDirectoryCount(database: BetterSqlite3.Database): number {
  const row = database.prepare(`SELECT COUNT(*) AS count FROM event_workspaces WHERE label LIKE '目录 %'`).get() as { count: number }
  return row.count
}

function readMarker(markerPath: string): string {
  if (!existsSync(markerPath)) {
    return ''
  }
  return readFileSync(markerPath, 'utf8').trim()
}

export function repositoryProfileMarker(userData: string): string {
  return path.join(userData, 'repository-profile')
}
