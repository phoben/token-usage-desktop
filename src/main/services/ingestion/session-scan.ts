import { createHash } from 'node:crypto'
import { statSync } from 'node:fs'
import path from 'node:path'
import { isExcludedSessionFile } from './session-exclusion'
import { statDay } from '../usage/aggregate'
import type { ScanActivity } from '../../../shared/contracts/scan-activity'
import { applyEvents, type EventStore } from '../usage/apply'
import { applyTurnDurations, type TurnDurationStore } from '../usage/apply-turn-duration'
import { nextEmitAt } from './emit-budget'
import { sessionParserVersion } from './parser-version'
import type { CheckpointStore } from './source-file-store'
import type { SessionStamp } from '../usage/session-identity'
import type { CanonicalEvent } from '../usage/event'
import type { CollectionGate } from './collection-gate'
import type { EventEvidence, ListedSessionFile, SourceAdapter } from './types'
import { antigravityToolId } from './sources/antigravity/parse'

export function sessionPathHash(filePath: string): string {
  return createHash('sha256').update(path.resolve(filePath)).digest('hex')
}

export function orderSessionFiles(files: readonly ListedSessionFile[], today: string, timeZone: string): ListedSessionFile[] {
  const recent: ListedSessionFile[] = []
  const older: ListedSessionFile[] = []
  for (const file of files) {
    const day = statDay(new Date(file.mtimeMs).toISOString(), timeZone)
    if (day === today) {
      recent.push(file)
    } else {
      older.push(file)
    }
  }
  recent.sort(byPath)
  older.sort(byPath)
  return [...recent, ...older]
}

export async function scanSessionFiles(options: {
  readonly adapters: readonly SourceAdapter[]
  readonly store: EventStore
  readonly durationStore?: TurnDurationStore
  readonly checkpoints: CheckpointStore
  readonly timeZone: string
  readonly now?: Date
  readonly parserVersion?: number
  readonly stopped?: () => boolean
  readonly attribute?: (evidence: readonly EventEvidence[]) => void
  readonly rememberSession?: (events: readonly CanonicalEvent[], session: SessionStamp) => void
  readonly commit?: (work: () => void) => void
  readonly afterWrite?: () => void
  readonly onActivity?: (activity: ScanActivity) => void
  readonly onProgress?: () => void
  readonly onCommitted?: () => void
  readonly onTodayCommitted?: () => void
  readonly onRoundComplete?: (summary: { readonly wroteHistory: boolean }) => void
  readonly collectionGate?: CollectionGate
  readonly excludedDirectories?: () => readonly string[]
  readonly reconcileSkippedAntigravity?: (
    adapter: SourceAdapter,
    filePath: string,
    parseSessionFile: (filePath: string) => Promise<Awaited<ReturnType<NonNullable<SourceAdapter['parseSessionFile']>>>>,
  ) => Promise<boolean>
}): Promise<void> {
  const now = options.now ?? new Date()
  const parserVersion = options.parserVersion ?? sessionParserVersion
  const today = statDay(now.toISOString(), options.timeZone)
  const excluded = options.excludedDirectories?.() ?? []
  const stopped = options.stopped ?? (() => false)
  const commit = options.commit ?? ((work: () => void) => work())
  let wrote = false
  let wroteHistory = false
  let wroteToday = false
  let lastProgressAt = 0
  let lastCommitNoticeAt = 0
  const notifyProgress = (force: boolean): void => {
    if (options.onProgress === undefined) {
      return
    }
    const stampAt = Date.now()
    const next = nextEmitAt(lastProgressAt, stampAt, force ? 0 : 300)
    if (next === null) {
      return
    }
    lastProgressAt = next
    options.onProgress()
  }
  const notifyCommittedSoon = (): void => {
    if (options.onCommitted === undefined) {
      return
    }
    const stampAt = Date.now()
    const next = nextEmitAt(lastCommitNoticeAt, stampAt, 2_000)
    if (next === null) {
      return
    }
    lastCommitNoticeAt = next
    options.onCommitted()
  }
  notifyProgress(true)
  const finish = (): void => {
    options.onActivity?.('idle')
  }
  for (const adapter of options.adapters) {
    if (stopped()) {
      finish()
      return
    }
    const list = adapter.listSessionFiles
    const parse = adapter.parseSessionFile
    if (list === undefined || parse === undefined) {
      continue
    }
    let listed: readonly ListedSessionFile[]
    try {
      listed = list()
    } catch {
      continue
    }
    for (const file of orderSessionFiles(listed, today, options.timeZone)) {
      if (stopped()) {
        finish()
        return
      }
      await yieldTurn()
      if (stopped()) {
        finish()
        return
      }
      options.onActivity?.('scanning')
      if (excluded.length > 0 && (await isExcludedSessionFile(file.path, excluded))) {
        continue
      }
      const pathHash = sessionPathHash(file.path)
      const saved = options.checkpoints.get(adapter.descriptor.toolId, pathHash)
      if (
        saved !== null &&
        saved.complete &&
        saved.parserVersion === parserVersion &&
        saved.size === file.size &&
        saved.mtimeMs === file.mtimeMs
      ) {
        if (
          adapter.descriptor.toolId === antigravityToolId &&
          options.reconcileSkippedAntigravity !== undefined &&
          parse !== undefined
        ) {
          try {
            await options.reconcileSkippedAntigravity(adapter, file.path, parse)
          } catch {
            // 伴生 db 补归属失败不阻断扫描。
          }
        }
        continue
      }
      const isTodayFile = statDay(new Date(file.mtimeMs).toISOString(), options.timeZone) === today
      options.collectionGate?.beginFile()
      let parsed: Awaited<ReturnType<NonNullable<SourceAdapter['parseSessionFile']>>>
      try {
        parsed = await parse(file.path)
      } catch {
        options.collectionGate?.endFile()
        recordParseFailure(options.checkpoints, commit, adapter.descriptor.toolId, pathHash, file, parserVersion)
        continue
      }
      const fresh = stamp(file.path)
      if (fresh === null || fresh.size !== file.size || fresh.mtimeMs !== file.mtimeMs) {
        options.collectionGate?.endFile()
        continue
      }
      try {
        options.onActivity?.('writing')
        const events = parsed.events
        const batches = Math.max(1, Math.ceil(events.length / writeBatchSize))
        for (let index = 0; index < batches; index += 1) {
          if (stopped()) {
            finish()
            return
          }
          const slice = events.slice(index * writeBatchSize, (index + 1) * writeBatchSize)
          const last = index === batches - 1
          await yieldTurn()
          commit(() => {
            if (slice.length > 0) {
              applyEvents(options.store, slice)
            }
            const sliceEvidence = parsed.evidence.filter((item) =>
              slice.some(
                (event) => event.toolId === item.toolId && event.sourceId === item.sourceId && event.eventKey === item.eventKey,
              ),
            )
            if (options.attribute !== undefined && sliceEvidence.length > 0) {
              try {
                options.attribute(sliceEvidence)
              } catch {
                // 归属失败不回滚这个文件已经解析出的用量。
              }
            }
            if (parsed.session != null && options.rememberSession !== undefined && slice.length > 0) {
              try {
                options.rememberSession(slice, parsed.session)
              } catch {
                // 会话层失败不回滚这个文件已经解析出的用量。
              }
            }
            if (last) {
              const durations = parsed.durations ?? []
              if (durations.length > 0 && options.durationStore !== undefined) {
                applyTurnDurations(options.durationStore, durations)
              }
              options.checkpoints.save({
                toolId: adapter.descriptor.toolId,
                pathHash,
                size: fresh.size,
                mtimeMs: fresh.mtimeMs,
                parserVersion,
                complete: true,
                failCount: 0,
              })
            }
          })
        }
      } catch {
        options.collectionGate?.endFile()
        recordParseFailure(options.checkpoints, commit, adapter.descriptor.toolId, pathHash, file, parserVersion)
        continue
      }
      options.collectionGate?.endFile()
      wrote = true
      if (isTodayFile) {
        wroteToday = true
        options.onTodayCommitted?.()
      } else {
        wroteHistory = true
      }
      notifyProgress(false)
      notifyCommittedSoon()
      if (stopped()) {
        break
      }
    }
  }
  if (wrote && options.afterWrite !== undefined) {
    try {
      options.afterWrite()
    } catch {
      // 检查点失败不撤销已经入账的用量。
    }
  }
  notifyProgress(true)
  if (wrote) {
    options.onRoundComplete?.({ wroteHistory })
    if (!wroteToday) {
      options.onCommitted?.()
    }
  }
  finish()
}

const writeBatchSize = 200
const maxParseFailures = 3

function recordParseFailure(
  checkpoints: CheckpointStore,
  commit: (work: () => void) => void,
  toolId: string,
  pathHash: string,
  file: ListedSessionFile,
  parserVersion: number,
): void {
  const saved = checkpoints.get(toolId, pathHash)
  const failCount = (saved?.failCount ?? 0) + 1
  commit(() => {
    checkpoints.save({
      toolId,
      pathHash,
      size: file.size,
      mtimeMs: file.mtimeMs,
      parserVersion,
      complete: failCount >= maxParseFailures,
      failCount,
    })
  })
}

function stamp(filePath: string): ListedSessionFile | null {
  try {
    const info = statSync(filePath)
    if (!info.isFile()) {
      return null
    }
    return { path: filePath, size: info.size, mtimeMs: Math.round(info.mtimeMs) }
  } catch {
    return null
  }
}

function byPath(left: ListedSessionFile, right: ListedSessionFile): number {
  if (left.path < right.path) {
    return -1
  }
  if (left.path > right.path) {
    return 1
  }
  return 0
}

function yieldTurn(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}
