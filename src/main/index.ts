import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, Menu } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import './env-setup'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerWindowIpc } from './ipc/window'
import { startIngestion } from './services/ingestion/ingest'
import { productionAdapters } from './services/ingestion/production-registry'
import { createSqliteEventStore } from './services/usage/sqlite-store'

const mainDir = path.dirname(fileURLToPath(import.meta.url))
const appUserModelId = 'local.token-usage.desktop'
let ledger: BetterSqlite3.Database | null = null
let ingestion: { stop(): void } | null = null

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
  registerWindowIpc()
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
  })
  createWindow()
  ingestion = startIngestion(productionAdapters, createSqliteEventStore(ledger))
})

app.on('will-quit', () => {
  ingestion?.stop()
  ingestion = null
  ledger?.close()
  ledger = null
})

app.on('window-all-closed', () => {
  app.quit()
})
