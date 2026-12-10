import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'
import type { AssignmentRequest, SuppressUnassignedRequest } from '../../../shared/contracts/desktop-api'
import type { BackfillProgress } from '../../../shared/contracts/backfill-progress'
import type { ScanActivity } from '../../../shared/contracts/scan-activity'
import { scanIntervalMs } from '../../../shared/contracts/scan-interval'
import type { ProjectGroupLayoutPatch } from '../../../shared/contracts/project-groups'
import type { ReportQuery, SessionListRequest, UnassignedItem, UsageReport } from '../../../shared/contracts/usage-report'
import { readExcludedDirectories } from '../../excluded-directories'
import { readScanMode } from '../../scan-mode'
import { writeEventSessions } from '../usage/assignment-store'
import { checkpointFromText, checkpointText, settleCalendar } from '../usage/day-boundary'
import { applyAttribution } from '../usage/apply-attribution'
import { applyProjectGroupLayout, createProjectGroup, deleteProjectGroup } from '../usage/group-store'
import { loadToolSessions, loadUnassignedItems, loadUsageReport, loadWorkbookBytes } from '../usage/load-report'
import { applyAssignmentRequest, applySuppressRequest } from '../usage/report-actions'
import { createSqliteEventStore, readEventTimes } from '../usage/sqlite-store'
import { createSqliteTurnDurationStore } from '../usage/turn-duration-store'
import { readWindowsTimeZone } from '../usage/windows-time-zone'
import { sqlTraySummary } from '../usage/sql-tray-summary'
import type { TraySummary } from '../../tray-summary'
import { createCollectionGate } from '../ingestion/collection-gate'
import { startIngestion, type IngestionRun } from '../ingestion/ingest'
import { productionAdapters } from '../ingestion/production-registry'
import { backfillEventSessions, sessionLayerMarker } from '../ingestion/session-backfill'
import { backfillRepositoryProfiles, repositoryProfileMarker } from '../ingestion/repository-backfill'
import {
  backfillAntigravityWorkspaces,
  reconcileSkippedAntigravityFile,
} from '../ingestion/sources/antigravity/workspace-backfill'
import { readBackfillProgress } from '../ingestion/read-backfill-progress'
import { readToolSourceStatuses } from '../ingestion/read-source-status'
import { createSqliteCheckpointStore } from '../ingestion/source-file-store'
import type { ParsedSessionFile } from '../ingestion/types'
import type { ToolSourceStatus } from '../../../shared/contracts/source-status'
import { planUiNotify } from './ui-notify-budget'

type SqliteDatabase = BetterSqlite3.Database

export type LedgerRuntime = {
  query(query: ReportQuery, excludedDirectories: readonly string[]): UsageReport
  sessions(request: SessionListRequest, excludedDirectories: readonly string[]): readonly import('../../../shared/contracts/usage-report').ReportSessionNode[]
  unassigned(query: ReportQuery, includeHidden: boolean, excludedDirectories: readonly string[]): readonly UnassignedItem[]
  exportBytes(query: ReportQuery, excludedDirectories: readonly string[], exportedAt: string): Promise<Uint8Array>
  assign(request: AssignmentRequest): void
  suppress(request: SuppressUnassignedRequest): void
  createGroup(name: string): string
  deleteGroup(groupId: string): void
  applyGroupLayout(patch: ProjectGroupLayoutPatch): void
  setIntervalMs(intervalMs: number): void
  setCollectionActive(active: boolean): void
  setUiVisible(visible: boolean): void
  summary(): TraySummary
  sourceStatuses(excludedDirectories: readonly string[]): readonly ToolSourceStatus[]
  start(): void
  refreshNow(): void
  settle(): void
  stop(): void
}

export function startLedgerRuntime(options: {
  readonly userData: string
  readonly database: SqliteDatabase
  readonly parseFile: (toolId: string, filePath: string) => Promise<ParsedSessionFile>
  readonly notifyActivity: (activity: ScanActivity) => void
  readonly notifyBackfill: (progress: BackfillProgress) => void
  readonly notifyUpdated: () => void
  readonly notifyRoundIdle?: () => void
}): LedgerRuntime {
  const database = options.database
  const tools = productionAdapters.map((adapter) => adapter.descriptor)
  const collectionGate = createCollectionGate()
  let intervalMs = scanIntervalMs(readScanMode(options.userData))
  let ingestion: IngestionRun | null = null
  let started = false
  let closed = false
  let uiVisible = true
  let lastUiNotifyAt = 0
  let pendingUiNotifyTimer: ReturnType<typeof setTimeout> | null = null

  function clearScheduledUiNotify(): void {
    if (pendingUiNotifyTimer !== null) {
      clearTimeout(pendingUiNotifyTimer)
      pendingUiNotifyTimer = null
    }
  }

  /** 用户操作等需要立刻反映到页面的变更。 */
  function markLedgerDataChanged(): void {
    if (!uiVisible) {
      return
    }
    clearScheduledUiNotify()
    lastUiNotifyAt = Date.now()
    options.notifyUpdated()
  }

  /** 采集写入驱动的刷新：合并到所选扫描间隔内，避免几秒刷一次整表。 */
  function scheduleLedgerUiNotify(): void {
    if (!uiVisible) {
      return
    }
    const now = Date.now()
    const plan = planUiNotify(lastUiNotifyAt, now, intervalMs, pendingUiNotifyTimer !== null)
    if (plan.action === 'now') {
      clearScheduledUiNotify()
      lastUiNotifyAt = now
      options.notifyUpdated()
      return
    }
    if (plan.action === 'noop') {
      return
    }
    pendingUiNotifyTimer = setTimeout(() => {
      pendingUiNotifyTimer = null
      if (!uiVisible) {
        return
      }
      lastUiNotifyAt = Date.now()
      options.notifyUpdated()
    }, plan.delayMs)
  }

  function settle(): void {
    const file = path.join(options.userData, 'day-checkpoint')
    let text: string | null = null
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      text = null
    }
    const settled = settleCalendar({
      now: new Date(),
      timeZone: readWindowsTimeZone(),
      checkpoint: checkpointFromText(text),
      events: readEventTimes(database),
    })
    writeFileSync(file, checkpointText(settled.checkpoint), 'utf8')
  }

  return {
    query(query, excludedDirectories) {
      return loadUsageReport(database, tools, query, {
        includeUnassignedItems: false,
        includeSessions: false,
        excludedDirectories,
      })
    },
    sessions(request, excludedDirectories) {
      return loadToolSessions(database, tools, request, excludedDirectories)
    },
    unassigned(query, includeHidden, excludedDirectories) {
      return loadUnassignedItems(database, tools, query, includeHidden, excludedDirectories)
    },
    async exportBytes(query, excludedDirectories, exportedAt) {
      const bytes = await loadWorkbookBytes(database, tools, query, excludedDirectories, exportedAt)
      return new Uint8Array(bytes)
    },
    assign(request) {
      applyAssignmentRequest(database, request)
      markLedgerDataChanged()
    },
    suppress(request) {
      applySuppressRequest(database, request)
      markLedgerDataChanged()
    },
    createGroup(name) {
      const groupId = createProjectGroup(database, name)
      markLedgerDataChanged()
      return groupId
    },
    deleteGroup(groupId) {
      deleteProjectGroup(database, groupId)
      markLedgerDataChanged()
    },
    applyGroupLayout(patch) {
      applyProjectGroupLayout(database, patch)
      markLedgerDataChanged()
    },
    setIntervalMs(next) {
      intervalMs = next
      ingestion?.setIntervalMs(next)
      if (pendingUiNotifyTimer !== null) {
        clearScheduledUiNotify()
        scheduleLedgerUiNotify()
      }
    },
    setCollectionActive(active) {
      if (active) {
        collectionGate.resume()
      } else {
        collectionGate.pause()
      }
      ingestion?.syncCollection()
    },
    setUiVisible(visible) {
      uiVisible = visible
      if (!visible) {
        clearScheduledUiNotify()
      }
    },
    sourceStatuses(excludedDirectories) {
      if (closed) {
        throw new Error('本地账本已经关闭')
      }
      return readToolSourceStatuses(productionAdapters, createSqliteCheckpointStore(database), {
        excludedDirectories,
      })
    },
    summary() {
      if (closed) {
        throw new Error('本地账本已经关闭')
      }
      return sqlTraySummary(database, tools, readWindowsTimeZone(), readExcludedDirectories(options.userData))
    },
    start() {
      if (started) {
        return
      }
      started = true
      settle()
      const checkpoints = createSqliteCheckpointStore(database)
      const timeZone = readWindowsTimeZone()
      void readBackfillProgress(productionAdapters, checkpoints, {
        timeZone,
        excludedDirectories: readExcludedDirectories(options.userData),
      }).then(options.notifyBackfill)
      const adapters = productionAdapters.map((adapter) => ({
        ...adapter,
        parseSessionFile: (filePath: string) => options.parseFile(adapter.descriptor.toolId, filePath),
      }))
      void backfillRepositoryProfiles({
        adapters: productionAdapters,
        database,
        checkpoints,
        markerPath: repositoryProfileMarker(options.userData),
      }).then((renamed) => {
        if (renamed) {
          markLedgerDataChanged()
        }
      })
      void backfillEventSessions({
        adapters,
        database,
        checkpoints,
        markerPath: sessionLayerMarker(options.userData),
      }).then((linked) => {
        if (linked) {
          markLedgerDataChanged()
        }
      })
      void backfillAntigravityWorkspaces({
        adapters,
        database,
        checkpoints,
        attribute: (items) => {
          applyAttribution(database, items)
        },
      }).then((linked) => {
        if (linked) {
          markLedgerDataChanged()
        }
      })
      const attributeWorkspace = (items: readonly import('../ingestion/types').EventEvidence[]): void => {
        applyAttribution(database, items)
      }
      ingestion = startIngestion(adapters, createSqliteEventStore(database, timeZone), {
        intervalMs,
        timeZone,
        checkpoints,
        collectionGate,
        durationStore: createSqliteTurnDurationStore(database, timeZone),
        commit(work) {
          database.transaction(work)()
        },
        afterWrite() {
          database.pragma('wal_checkpoint(PASSIVE)')
        },
        attribute(items) {
          applyAttribution(database, items)
        },
        rememberSession(events, session) {
          writeEventSessions(database, events, session)
        },
        onActivity: options.notifyActivity,
        onProgress() {
          void readBackfillProgress(productionAdapters, checkpoints, {
            timeZone: readWindowsTimeZone(),
            excludedDirectories: readExcludedDirectories(options.userData),
          }).then(options.notifyBackfill)
        },
        onTodayCommitted: scheduleLedgerUiNotify,
        onRoundComplete() {
          scheduleLedgerUiNotify()
          void ingestion?.whenIdle().then(() => {
            options.notifyRoundIdle?.()
          })
        },
        excludedDirectories: () => readExcludedDirectories(options.userData),
        reconcileSkippedAntigravity: async (_adapter, filePath, parseSessionFile) => {
          const changed = await reconcileSkippedAntigravityFile(database, parseSessionFile, filePath, attributeWorkspace)
          if (changed) {
            markLedgerDataChanged()
          }
          return changed
        },
      })
    },
    refreshNow() {
      if (closed) {
        throw new Error('本地账本已经关闭')
      }
      markLedgerDataChanged()
      ingestion?.syncCollection()
    },
    settle,
    stop() {
      clearScheduledUiNotify()
      ingestion?.stop()
      ingestion = null
      if (!closed) {
        closed = true
        database.close()
      }
    },
  }
}