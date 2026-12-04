import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'
import type { AssignmentRequest, SuppressUnassignedRequest } from '../../../shared/contracts/desktop-api'
import type { BackfillProgress } from '../../../shared/contracts/backfill-progress'
import type { ScanActivity } from '../../../shared/contracts/scan-activity'
import { scanIntervalMs } from '../../../shared/contracts/scan-interval'
import type { ProjectGroupLayoutPatch } from '../../../shared/contracts/project-groups'
import type { ReportQuery, UnassignedItem, UsageReport } from '../../../shared/contracts/usage-report'
import { readExcludedDirectories } from '../../excluded-directories'
import { readScanMode } from '../../scan-mode'
import { writeEventSessions } from '../usage/assignment-store'
import { checkpointFromText, checkpointText, settleCalendar } from '../usage/day-boundary'
import { applyAttribution } from '../usage/apply-attribution'
import { applyProjectGroupLayout, createProjectGroup, deleteProjectGroup } from '../usage/group-store'
import { loadUnassignedItems, loadUsageReport, loadWorkbookBytes } from '../usage/load-report'
import { invalidateReportSourceCache } from '../usage/report-source-cache'
import { applyAssignmentRequest, applySuppressRequest } from '../usage/report-actions'
import { createSqliteEventStore, readEventTimes } from '../usage/sqlite-store'
import { createSqliteTurnDurationStore } from '../usage/turn-duration-store'
import { statDay } from '../usage/aggregate'
import { readWindowsTimeZone } from '../usage/windows-time-zone'
import { traySummary, type TraySummary } from '../../tray-summary'
import { startIngestion, type IngestionRun } from '../ingestion/ingest'
import { productionAdapters } from '../ingestion/production-registry'
import { backfillEventSessions, sessionLayerMarker } from '../ingestion/session-backfill'
import { backfillRepositoryProfiles, repositoryProfileMarker } from '../ingestion/repository-backfill'
import { readBackfillProgress } from '../ingestion/read-backfill-progress'
import { readToolSourceStatuses } from '../ingestion/read-source-status'
import { createSqliteCheckpointStore } from '../ingestion/source-file-store'
import type { ParsedSessionFile } from '../ingestion/types'
import type { ToolSourceStatus } from '../../../shared/contracts/source-status'

type SqliteDatabase = BetterSqlite3.Database

export type LedgerRuntime = {
  query(query: ReportQuery, excludedDirectories: readonly string[]): UsageReport
  unassigned(query: ReportQuery, includeHidden: boolean, excludedDirectories: readonly string[]): readonly UnassignedItem[]
  exportBytes(query: ReportQuery, excludedDirectories: readonly string[], exportedAt: string): Promise<Uint8Array>
  assign(request: AssignmentRequest): void
  suppress(request: SuppressUnassignedRequest): void
  createGroup(name: string): string
  deleteGroup(groupId: string): void
  applyGroupLayout(patch: ProjectGroupLayoutPatch): void
  setIntervalMs(intervalMs: number): void
  summary(): TraySummary
  sourceStatuses(excludedDirectories: readonly string[]): readonly ToolSourceStatus[]
  start(): void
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
}): LedgerRuntime {
  const database = options.database
  const tools = productionAdapters.map((adapter) => adapter.descriptor)
  let intervalMs = scanIntervalMs(readScanMode(options.userData))
  let ingestion: IngestionRun | null = null
  let started = false
  let closed = false

  function markLedgerDataChanged(): void {
    invalidateReportSourceCache()
    options.notifyUpdated()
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
        excludedDirectories,
      })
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
      const timeZone = readWindowsTimeZone()
      const today = statDay(new Date().toISOString(), timeZone)
      const report = loadUsageReport(
        database,
        tools,
        { projectId: null, groupId: null, toolId: null, model: null, startDay: today, endDay: today, today, timeZone },
        { includeUnassignedItems: false, excludedDirectories: readExcludedDirectories(options.userData) },
      )
      return traySummary({
        total: report.totals.total,
        duration: report.totals.duration,
        projects: report.projectReferences.map((project) => ({ name: project.name, today: project.today })),
      })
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
      ingestion = startIngestion(adapters, createSqliteEventStore(database), {
        intervalMs,
        timeZone: readWindowsTimeZone(),
        checkpoints,
        durationStore: createSqliteTurnDurationStore(database),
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
        onCommitted: markLedgerDataChanged,
        excludedDirectories: () => readExcludedDirectories(options.userData),
      })
    },
    settle,
    stop() {
      ingestion?.stop()
      ingestion = null
      if (!closed) {
        closed = true
        database.close()
      }
    },
  }
}
