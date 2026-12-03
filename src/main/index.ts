import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, Menu, powerMonitor } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import './env-setup'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerSettingsIpc } from './ipc/settings'
import { registerWindowIpc } from './ipc/window'
import { applyStartupChoice, createAppLifecycle, readStartupEnabled, writeStartupEnabled, trayIcon } from './lifecycle'
import { startIngestion } from './services/ingestion/ingest'
import { productionAdapters } from './services/ingestion/production-registry'
import { applyAttribution } from './services/usage/apply-attribution'
import { checkpointFromText, checkpointText, settleCalendar } from './services/usage/day-boundary'
import { eventIdentity } from './services/usage/event'
import { createSqliteEventStore, readStoredEvents } from './services/usage/sqlite-store'
import { readWindowsTimeZone } from './services/usage/windows-time-zone'

const mainDir = path.dirname(fileURLToPath(import.meta.url))
const appUserModelId = 'local.token-usage.desktop'
let ledger: BetterSqlite3.Database | null = null
let ingestion: { stop(): void } | null = null
let lifecycle: { bind(window: BrowserWindow): void } | null = null

if (process.platform === 'win32') {
  app.setAppUserModelId(appUserModelId)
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
  settleOpenDays()
  powerMonitor.on('resume', () => {
    settleOpenDays()
  })
  createWindow()
  ingestion = startIngestion(productionAdapters, createSqliteEventStore(ledger), {
    attribute(items) {
      if (ledger === null) {
        return
      }
      applyAttribution(ledger, items)
    },
  })
})

app.on('will-quit', () => {
  ingestion?.stop()
  ingestion = null
  ledger?.close()
  ledger = null
})

app.on('window-all-closed', () => {
  // 关窗只隐藏到托盘。完全退出由托盘「退出」触发。
})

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
    events: readStoredEvents(ledger).map((event) => ({ id: eventIdentity(event), occurredAt: event.occurredAt })),
  })
  writeFileSync(file, checkpointText(settled.checkpoint), 'utf8')
}
