import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'
import { writeEventSessions } from '../usage/assignment-store'
import { sessionPathHash } from './session-scan'
import type { CheckpointStore } from './source-file-store'
import type { SourceAdapter } from './types'

const sessionLayerMarkerVersion = '2'

export async function backfillEventSessions(options: {
  readonly adapters: readonly SourceAdapter[]
  readonly database: BetterSqlite3.Database
  readonly checkpoints: CheckpointStore
  readonly markerPath: string
}): Promise<boolean> {
  if (readMarker(options.markerPath) === sessionLayerMarkerVersion) {
    return false
  }
  let wrote = false
  let failed = false
  for (const adapter of options.adapters) {
    const list = adapter.listSessionFiles
    const parse = adapter.parseSessionFile
    if (list === undefined || parse === undefined) {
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
        const parsed = await parse(file.path)
        const session = parsed.session ?? null
        if (session !== null && parsed.events.length > 0) {
          options.database.transaction(() => {
            writeEventSessions(options.database, parsed.events, session)
          })()
          wrote = true
        }
      } catch {
        failed = true
      }
    }
  }
  if (!failed) {
    writeFileSync(options.markerPath, sessionLayerMarkerVersion, 'utf8')
  }
  return wrote
}

function readMarker(markerPath: string): string {
  if (!existsSync(markerPath)) {
    return ''
  }
  return readFileSync(markerPath, 'utf8').trim()
}

export function sessionLayerMarker(userData: string): string {
  return path.join(userData, 'session-layer')
}
