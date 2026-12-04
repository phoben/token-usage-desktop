import { isInsideDirectory } from '../../directory-exclusion'
import type { BackfillProgress, BackfillToolProgress } from '../../../shared/contracts/backfill-progress'
import { statDay } from '../usage/aggregate'
import { sessionParserVersion } from './parser-version'
import { sessionPathHash } from './session-scan'
import type { CheckpointStore } from './source-file-store'
import type { Discovery, ListedSessionFile, SourceAdapter } from './types'

export function readBackfillProgress(
  adapters: readonly SourceAdapter[],
  checkpoints: CheckpointStore,
  options: {
    readonly timeZone: string
    readonly now?: Date
    readonly excludedDirectories?: readonly string[]
    readonly parserVersion?: number
  },
): BackfillProgress {
  const parserVersion = options.parserVersion ?? sessionParserVersion
  const now = options.now ?? new Date()
  const today = statDay(now.toISOString(), options.timeZone)
  const excluded = options.excludedDirectories ?? []
  const tools: BackfillToolProgress[] = []
  for (const adapter of adapters) {
    const row = toolProgress(adapter, checkpoints, parserVersion, today, options.timeZone, excluded)
    if (row !== null) {
      tools.push(row)
    }
  }
  return { waveId: String(parserVersion), tools }
}

function toolProgress(
  adapter: SourceAdapter,
  checkpoints: CheckpointStore,
  parserVersion: number,
  today: string,
  timeZone: string,
  excluded: readonly string[],
): BackfillToolProgress | null {
  const discovery = firstDiscovery(adapter)
  if (discovery === null || discovery.readability !== 'readable') {
    return null
  }
  const files = listFiles(adapter).filter((file) => !isExcludedPath(file.path, excluded))
  if (files.length === 0) {
    return null
  }
  let todayIndexed = 0
  let todayTotal = 0
  let historyIndexed = 0
  let historyTotal = 0
  for (const file of files) {
    const indexed = isFileIndexed(checkpoints, adapter.descriptor.toolId, file, parserVersion)
    const isToday = statDay(new Date(file.mtimeMs).toISOString(), timeZone) === today
    if (isToday) {
      todayTotal += 1
      if (indexed) {
        todayIndexed += 1
      }
    } else {
      historyTotal += 1
      if (indexed) {
        historyIndexed += 1
      }
    }
  }
  return {
    toolId: adapter.descriptor.toolId,
    displayName: adapter.descriptor.displayName,
    iconKey: adapter.descriptor.iconKey,
    todayIndexed,
    todayTotal,
    historyIndexed,
    historyTotal,
  }
}

function firstDiscovery(adapter: SourceAdapter): Discovery | null {
  try {
    return adapter.discover()[0] ?? null
  } catch {
    return null
  }
}

function listFiles(adapter: SourceAdapter): readonly ListedSessionFile[] {
  const list = adapter.listSessionFiles
  if (list === undefined) {
    return []
  }
  try {
    return list()
  } catch {
    return []
  }
}

function isExcludedPath(filePath: string, excluded: readonly string[]): boolean {
  return excluded.some((directory) => isInsideDirectory(directory, filePath))
}

function isFileIndexed(checkpoints: CheckpointStore, toolId: string, file: ListedSessionFile, parserVersion: number): boolean {
  const saved = checkpoints.get(toolId, sessionPathHash(file.path))
  return saved !== null && saved.complete && saved.parserVersion === parserVersion && saved.size === file.size && saved.mtimeMs === file.mtimeMs
}
