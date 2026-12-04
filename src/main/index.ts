import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, Menu, powerMonitor } from 'electron'
import type { ScanActivity } from '../shared/contracts/scan-activity'
import { scanChannels } from '../shared/contracts/scan-activity'
import type BetterSqlite3 from 'better-sqlite3'
import './env-setup'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerSettingsIpc } from './ipc/settings'
import { registerWindowIpc } from './ipc/window'
import { applyStartupChoice, createAppLifecycle, readStartupEnabled, writeStartupEnabled, trayIcon } from './lifecycle'
import { readExcludedDirectories, writeExcludedDirectories } from './excluded-directories'
import { readScanMode, writeScanMode } from './scan-mode'
import { startIngestion, type IngestionRun } from './services/ingestion/ingest'
import { productionAdapters } from './services/ingestion/production-registry'
import { backfillRepositoryProfiles, repositoryProfileMarker } from './services/ingestion/repository-backfill'
import { backfillEventSessions, sessionLayerMarker } from './services/ingestion/session-backfill'
import { createSqliteCheckpointStore } from './services/ingestion/source-file-store'
import { createWorkerParser } from './services/ingestion/worker-parser'
import type { ParsedSessionFile } from './services/ingestion/types'
import { applyAttribution } from './services/usage/apply-attribution'
import { copyKnownDirectoryLabels, writeEventSessions } from './services/usage/assignment-store'
import { checkpointFromText, checkpointText, settleCalendar } from './services/usage/day-boundary'
import { createSqliteEventStore, readEventTimes } from './services/usage/sqlite-store'
import { readWindowsTimeZone } from './services/usage/windows-time-zone'
import { scanIntervalMs } from '../shared/contracts/scan-interval'

const mainDir = path.dirname(fileURLToPath(import.meta.url))
const appUserModelId = 'local.token-usage.desktop'
let ledger: BetterSqlite3.Database | null = null
let ingestion: IngestionRun | null = null
let parseWorker: { parse(toolId: string, filePath: string): Promise<ParsedSessionFile>; stop(): void } | null = null
let lifecycle: { bind(window: BrowserWindow): void } | null = null
let collectionStarted = false
let windowsBorderApplied = false
let startCollection: () => void = () => {}

if (process.platform === 'win32') {
  app.setAppUserModelId(appUserModelId)
}

function concealWindowsBorder(window: BrowserWindow): void {
  if (process.platform !== 'win32' || window.isDestroyed() || windowsBorderApplied) {
    return
  }
  windowsBorderApplied = true
  const hwnd = window.getNativeWindowHandle().readBigUInt64LE(0)
  if (hwnd <= 0n) {
    return
  }
  const scriptPath = path.join(app.getPath('temp'), 'ledger-dwm-border.ps1')
  writeFileSync(
    scriptPath,
    [
      'param([Int64]$Hwnd)',
      'Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public class LedgerDwm {',
      '  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);',
      '  public static void Apply(long value) {',
      '    var handle = new IntPtr(value);',
      '    int none = unchecked((int)0xFFFFFFFE);',
      '    DwmSetWindowAttribute(handle, 34, ref none, 4);',
      '    int round = 2;',
      '    DwmSetWindowAttribute(handle, 33, ref round, 4);',
      '  }',
      '}',
      '"@',
      '[LedgerDwm]::Apply($Hwnd)',
      '',
    ].join('\n'),
    'utf8',
  )
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', scriptPath, '-Hwnd', hwnd.toString()], {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  child.stderr?.on('data', (chunk: Buffer) => {
    console.error(chunk.toString('utf8'))
  })
}

function windowIconPath(): string | undefined {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'resources', 'icon.ico')
  return existsSync(iconPath) ? iconPath : undefined
}

function createWindow(): void {
  const iconPath = windowIconPath()
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 880,
    minHeight: 650,
    show: false,
    frame: false,
    thickFrame: true,
    roundedCorners: true,
    hasShadow: true,
    backgroundColor: '#07080a',
    autoHideMenuBar: true,
    ...(iconPath === undefined ? {} : { icon: iconPath }),
    webPreferences: {
      preload: path.join(mainDir, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  lifecycle?.bind(window)
  window.once('ready-to-show', () => {
    window.show()
    concealWindowsBorder(window)
    setImmediate(() => {
      startCollection()
    })
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl !== undefined && devServerUrl.length > 0) {
    void window.loadURL(devServerUrl)
    return
  }

  void window.loadFile(path.join(mainDir, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  try {
    ledger = openLedgerDatabase()
    copyKnownDirectoryLabels(ledger)
  } catch (error) {
    console.error(error)
    app.exit(1)
    return
  }

  Menu.setApplicationMenu(null)
  lifecycle = createAppLifecycle({
    icon: trayIcon(windowIconPath()),
    startupEnabled: readStartupEnabled(app.getPath('userData')),
    registerStartup(enabled) {
      app.setLoginItemSettings({ openAtLogin: enabled })
    },
    stopCollection() {
      ingestion?.stop()
      ingestion = null
    },
    openWindow() {
      createWindow()
      const windows = BrowserWindow.getAllWindows()
      const window = windows[windows.length - 1]
      if (window === undefined) {
        throw new Error('没有可打开的窗口')
      }
      return window
    },
  })
  const userData = app.getPath('userData')
  registerWindowIpc()
  registerSettingsIpc({
    readStartup: () => readStartupEnabled(userData),
    setStartup(enabled) {
      return applyStartupChoice(enabled, {
        write: (value) => {
          writeStartupEnabled(userData, value)
        },
        register: (value) => {
          app.setLoginItemSettings({ openAtLogin: value })
        },
      })
    },
    readScanMode: () => readScanMode(userData),
    setScanMode(mode) {
      const saved = writeScanMode(userData, mode)
      ingestion?.setIntervalMs(scanIntervalMs(saved))
      return saved
    },
    readExcludedDirectories: () => readExcludedDirectories(userData),
    setExcludedDirectories(directories) {
      const saved = writeExcludedDirectories(userData, directories)
      publishUpdated()
      return saved
    },
    async chooseExcludedDirectories() {
      const picked = await dialog.showOpenDialog({
        title: '选择要排除的工作区',
        properties: ['openDirectory', 'multiSelections'],
      })
      if (picked.canceled) {
        return []
      }
      return picked.filePaths
    },
  })
  registerReportIpc({
    database() {
      if (ledger === null) {
        throw new Error('本地账本尚未打开')
      }
      return ledger
    },
    tools() {
      return productionAdapters.map((adapter) => adapter.descriptor)
    },
    resolveTimeZone: readWindowsTimeZone,
    excludedDirectories: () => readExcludedDirectories(userData),
    async chooseExportFile(query) {
      const picked = await dialog.showSaveDialog({
        title: '导出当前范围',
        defaultPath: `用量-${query.startDay}_${query.endDay}.xlsx`,
        filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
      })
      if (picked.canceled || picked.filePath.length === 0) {
        return null
      }
      return picked.filePath
    },
  })
  powerMonitor.on('resume', () => {
    setImmediate(() => {
      settleOpenDays()
    })
  })
  startCollection = () => {
    if (collectionStarted || ledger === null) {
      return
    }
    collectionStarted = true
    const database = ledger
    const checkpoints = createSqliteCheckpointStore(database)
    settleOpenDays()
    parseWorker = createWorkerParser()
    const parsing = parseWorker
    const adapters = productionAdapters.map((adapter) => ({
      ...adapter,
      parseSessionFile: (filePath: string) => parsing.parse(adapter.descriptor.toolId, filePath),
    }))
    void backfillRepositoryProfiles({
      adapters: productionAdapters,
      database,
      checkpoints,
      markerPath: repositoryProfileMarker(userData),
    }).then((renamed) => {
      if (renamed) {
        publishUpdated()
      }
    })
    void backfillEventSessions({
      adapters,
      database,
      checkpoints,
      markerPath: sessionLayerMarker(userData),
    }).then((linked) => {
      if (linked) {
        publishUpdated()
      }
    })
    ingestion = startIngestion(adapters, createSqliteEventStore(database), {
      intervalMs: scanIntervalMs(readScanMode(userData)),
      timeZone: readWindowsTimeZone(),
      checkpoints,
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
      onActivity: publishActivity,
      onCommitted: publishUpdated,
      excludedDirectories: () => readExcludedDirectories(userData),
    })
  }
  createWindow()
})

app.on('will-quit', () => {
  ingestion?.stop()
  ingestion = null
  parseWorker?.stop()
  parseWorker = null
  ledger?.close()
  ledger = null
})

app.on('window-all-closed', () => {
  // 关窗只隐藏到托盘。完全退出由托盘「退出」触发。
})

function publishActivity(activity: ScanActivity): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(scanChannels.activity, activity)
    }
  }
}

function publishUpdated(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(scanChannels.updated)
    }
  }
}

function settleOpenDays(): void {
  if (ledger === null) {
    return
  }
  const file = path.join(app.getPath('userData'), 'day-checkpoint')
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
    events: readEventTimes(ledger),
  })
  writeFileSync(file, checkpointText(settled.checkpoint), 'utf8')
}
