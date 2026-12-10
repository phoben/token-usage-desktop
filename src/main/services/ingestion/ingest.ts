import { standardScanIntervalMs } from '../../../shared/contracts/refresh'
import type { ScanActivity } from '../../../shared/contracts/scan-activity'
import { applyEvents, type ApplyResult, type EventStore } from '../usage/apply'
import type { TurnDurationStore } from '../usage/apply-turn-duration'
import type { CanonicalEvent } from '../usage/event'
import { scanSessionFiles } from './session-scan'
import { createMemoryCheckpointStore, type CheckpointStore } from './source-file-store'
import type { CollectionGate } from './collection-gate'
import type { SessionStamp } from '../usage/session-identity'
import type { Discovery, EventEvidence, SourceAdapter } from './types'

export { delayedScanIntervalMs, liveScanIntervalMs, refreshIntervalMs, standardScanIntervalMs } from '../../../shared/contracts/refresh'

export type IngestSourceResult = {
  readonly toolId: string
  readonly discovery: Discovery
  readonly apply: ApplyResult | null
  readonly error: string | null
}

export function createRegistry(adapters: readonly SourceAdapter[]): readonly SourceAdapter[] {
  const seen = new Set<string>()
  for (const adapter of adapters) {
    if (adapter.descriptor.toolId.length === 0) {
      throw new Error('工具 ID 不能为空')
    }
    if (seen.has(adapter.descriptor.toolId)) {
      throw new Error(`工具重复注册: ${adapter.descriptor.toolId}`)
    }
    seen.add(adapter.descriptor.toolId)
  }
  return [...adapters]
}

export type IngestionRun = {
  stop(): void
  setIntervalMs(intervalMs: number): void
  syncCollection(): void
  whenIdle(): Promise<void>
}

export type IngestionOptions = {
  readonly intervalMs?: number
  readonly timeZone?: string
  readonly parserVersion?: number
  readonly attribute?: (evidence: readonly EventEvidence[]) => void
  readonly rememberSession?: (events: readonly CanonicalEvent[], session: SessionStamp) => void
  readonly checkpoints?: CheckpointStore
  readonly durationStore?: TurnDurationStore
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
}

export function startIngestion(
  adapters: readonly SourceAdapter[],
  store: EventStore,
  options?: IngestionOptions,
): IngestionRun {
  if (adapters.length > 0 && adapters.every(hasSessionFiles)) {
    return startFileIngestion(adapters, store, options)
  }
  return startBatchIngestion(adapters, store, options)
}

function startFileIngestion(
  adapters: readonly SourceAdapter[],
  store: EventStore,
  options?: IngestionOptions,
): IngestionRun {
  const checkpoints = options?.checkpoints ?? createMemoryCheckpointStore()
  const collectionGate = options?.collectionGate
  let stopped = false
  let running = true
  let queued = false
  let intervalMs = options?.intervalMs ?? standardScanIntervalMs
  let resolveIdle: (() => void) | null = null
  let idleWait = Promise.resolve()
  let timer: ReturnType<typeof setInterval> | null = null

  function collectionStopped(): boolean {
    return collectionGate?.stopped() ?? stopped
  }

  function syncCollectionTimer(): void {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    if (stopped) {
      return
    }
    if (collectionGate !== undefined && !collectionGate.active()) {
      return
    }
    timer = setInterval(kick, intervalMs)
  }

  function beginWait(): void {
    idleWait = new Promise<void>((resolve) => {
      resolveIdle = resolve
    })
  }

  async function pass(): Promise<void> {
    try {
      await scanSessionFiles({
        adapters,
        store,
        ...(options?.durationStore === undefined ? {} : { durationStore: options.durationStore }),
        checkpoints,
        timeZone: options?.timeZone ?? 'Asia/Shanghai',
        ...(options?.parserVersion === undefined ? {} : { parserVersion: options.parserVersion }),
        stopped: collectionStopped,
        ...(collectionGate === undefined ? {} : { collectionGate }),
        ...(options?.onTodayCommitted === undefined ? {} : { onTodayCommitted: options.onTodayCommitted }),
        ...(options?.onRoundComplete === undefined ? {} : { onRoundComplete: options.onRoundComplete }),
        ...(options?.attribute === undefined ? {} : { attribute: options.attribute }),
        ...(options?.rememberSession === undefined ? {} : { rememberSession: options.rememberSession }),
        ...(options?.commit === undefined ? {} : { commit: options.commit }),
        ...(options?.afterWrite === undefined ? {} : { afterWrite: options.afterWrite }),
        ...(options?.onActivity === undefined ? {} : { onActivity: options.onActivity }),
        ...(options?.onProgress === undefined ? {} : { onProgress: options.onProgress }),
        ...(options?.onCommitted === undefined ? {} : { onCommitted: options.onCommitted }),
        ...(options?.excludedDirectories === undefined ? {} : { excludedDirectories: options.excludedDirectories }),
        ...(options?.reconcileSkippedAntigravity === undefined
          ? {}
          : { reconcileSkippedAntigravity: options.reconcileSkippedAntigravity }),
      })
    } finally {
      if (!stopped && queued) {
        queued = false
        await pass()
        return
      }
      running = false
      const resolve = resolveIdle
      resolveIdle = null
      resolve?.()
    }
  }

  function kick(): void {
    if (stopped) {
      return
    }
    if (running) {
      queued = true
      return
    }
    running = true
    beginWait()
    void pass()
  }

  beginWait()
  syncCollectionTimer()
  setImmediate(() => {
    if (!collectionStopped()) {
      void pass()
    }
  })
  return {
    stop() {
      stopped = true
      syncCollectionTimer()
    },
    setIntervalMs(next: number) {
      intervalMs = next
      syncCollectionTimer()
    },
    syncCollection() {
      syncCollectionTimer()
      if (!collectionStopped()) {
        kick()
      }
    },
    whenIdle() {
      return running ? idleWait : Promise.resolve()
    },
  }
}

function hasSessionFiles(adapter: SourceAdapter): boolean {
  return typeof adapter.listSessionFiles === 'function' && typeof adapter.parseSessionFile === 'function'
}

function startBatchIngestion(
  adapters: readonly SourceAdapter[],
  store: EventStore,
  options?: IngestionOptions,
): IngestionRun {
  let intervalMs = options?.intervalMs ?? standardScanIntervalMs
  let stopped = false
  let scanning = false

  function scan(deferHistory: boolean): void {
    if (stopped || scanning) {
      return
    }
    scanning = true
    try {
      for (const adapter of adapters) {
        let discoveries: readonly Discovery[]
        try {
          discoveries = adapter.discover()
        } catch {
          continue
        }
        for (const discovery of discoveries) {
          if (discovery.readability !== 'readable') {
            continue
          }
          try {
            const today = adapter.readBatch(discovery.sourceId, null)
            applyEvents(store, today.events)
            attribute(today.evidence)
            if (today.done) {
              continue
            }
            const cursor = today.cursor
            const writeHistory = (): void => {
              if (stopped) {
                return
              }
              try {
                const history = adapter.readBatch(discovery.sourceId, cursor)
                applyEvents(store, history.events)
                attribute(history.evidence)
              } catch {
                // 历史回填失败时不把路径或原文写进日志。
              }
            }
            if (deferHistory) {
              setImmediate(writeHistory)
            } else {
              writeHistory()
            }
          } catch {
            // 今日读取失败时保留已打开的窗口，不写出路径。
          }
        }
      }
    } finally {
      scanning = false
    }
  }

  scan(true)
  let timer: ReturnType<typeof setInterval> | null = setInterval(() => {
    scan(false)
  }, intervalMs)
  return {
    stop() {
      stopped = true
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    },
    setIntervalMs(next: number) {
      intervalMs = next
      if (timer !== null) {
        clearInterval(timer)
      }
      if (!stopped) {
        timer = setInterval(() => {
          scan(false)
        }, intervalMs)
      }
    },
    syncCollection() {
      // 批量采集没有文件级 gate，保持空操作。
    },
    whenIdle() {
      return Promise.resolve()
    },
  }

  function attribute(evidence: readonly EventEvidence[] | undefined): void {
    if (evidence === undefined || evidence.length === 0 || options?.attribute === undefined) {
      return
    }
    try {
      options.attribute(evidence)
    } catch {
      // 归属失败不中断采集，也不写出路径或原文。
    }
  }
}

export function ingest(adapters: readonly SourceAdapter[], store: EventStore): readonly IngestSourceResult[] {
  const results: IngestSourceResult[] = []
  for (const adapter of adapters) {
    let discoveries: readonly Discovery[]
    try {
      discoveries = adapter.discover()
    } catch (error) {
      results.push({
        toolId: adapter.descriptor.toolId,
        discovery: {
          sourceId: adapter.descriptor.toolId,
          readability: 'unsupported',
          version: null,
          diagnostic: errorText(error),
        },
        apply: null,
        error: errorText(error),
      })
      continue
    }

    for (const discovery of discoveries) {
      if (discovery.readability !== 'readable') {
        results.push({
          toolId: adapter.descriptor.toolId,
          discovery,
          apply: null,
          error: null,
        })
        continue
      }
      try {
        const events = readAll(adapter, discovery.sourceId)
        results.push({
          toolId: adapter.descriptor.toolId,
          discovery,
          apply: applyEvents(store, events),
          error: null,
        })
      } catch (error) {
        results.push({
          toolId: adapter.descriptor.toolId,
          discovery,
          apply: null,
          error: errorText(error),
        })
      }
    }
  }
  return results
}

function readAll(adapter: SourceAdapter, sourceId: string): CanonicalEvent[] {
  const events: CanonicalEvent[] = []
  let cursor: string | null = null
  let guard = 0
  for (;;) {
    const batch = adapter.readBatch(sourceId, cursor)
    events.push(...batch.events)
    if (batch.done) {
      return events
    }
    if (batch.cursor === null || batch.cursor === cursor) {
      throw new Error(`来源游标没有前进: ${sourceId}`)
    }
    cursor = batch.cursor
    guard += 1
    if (guard > 1000) {
      throw new Error(`来源批次过多: ${sourceId}`)
    }
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '来源读取失败'
}
