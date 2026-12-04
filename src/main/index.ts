import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, Menu, powerMonitor } from 'electron'
import { chromeBackground } from '../shared/chrome-color'
import type { LedgerStatus } from '../shared/contracts/ledger-status'
import { scanChannels } from '../shared/contracts/scan-activity'
import { scanIntervalMs } from '../shared/contracts/scan-interval'
import './env-setup'
import { registerGroupIpc } from './ipc/groups'
import { registerReportIpc } from './ipc/report'
import { registerScanIpc } from './ipc/scan'
import { registerSettingsIpc } from './ipc/settings'
import { registerUpdateIpc } from './ipc/update'
import { registerWindowIpc } from './ipc/window'
import { createUpdateHost } from './services/update/update-host'
import { applyStartupChoice, createAppLifecycle, readStartupEnabled, writeStartupEnabled, trayIcon } from './lifecycle'
import { readExcludedDirectories, writeExcludedDirectories } from './excluded-directories'
import { readScanMode, writeScanMode } from './scan-mode'
import { createLedgerHost, type LedgerHost } from './services/ledger/ledger-host'
import { readWindowsTimeZone } from './services/usage/windows-time-zone'

const mainDir = path.dirname(fileURLToPath(import.meta.url))
const appUserModelId = 'local.token-usage.desktop'
let ledgerHost: LedgerHost | null = null
let updateHost: ReturnType<typeof createUpdateHost> | null = null
let unregisterUpdateIpc: (() => void) | null = null
let lifecycle: ReturnType<typeof createAppLifecycle> | null = null
let windowsBorderApplied = false
let quitting = false
let startCollection: () => void = () => {}
let lastLedgerStatus: LedgerStatus | null = null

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
    width: 1480,
    height: 860,
    minWidth: 960,
    minHeight: 650,
    show: false,
    frame: false,
    thickFrame: true,
    roundedCorners: true,
    hasShadow: true,
    backgroundColor: chromeBackground.dark,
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

void app.whenReady().then(async () => {
  const host = createLedgerHost({
    onStatus: publishStatus,
    onUpdated: publishUpdated,
  })
  ledgerHost = host
  const userData = app.getPath('userData')
  try {
    await host.open(userData)
  } catch (error) {
    console.error(error)
    await host.close().catch(() => undefined)
    app.exit(1)
    return
  }

  Menu.setApplicationMenu(null)
  lifecycle = createAppLifecycle({
    icon: trayIcon(windowIconPath()),
    startupEnabled: readStartupEnabled(userData),
    registerStartup(enabled) {
      app.setLoginItemSettings({ openAtLogin: enabled })
    },
    stopCollection() {
      void host.stop()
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
    readScanMode: () => readScanMode(userData),
    setScanMode(mode) {
      const saved = writeScanMode(userData, mode)
      void host.setIntervalMs(scanIntervalMs(saved))
      lifecycle?.rebuild()
    },
  })
  refreshTray = () => {
    if (trayRefreshRunning) {
      trayRefreshAgain = true
      return
    }
    trayRefreshRunning = true
    void host
      .summary()
      .then((summary) => {
        lifecycle?.applySummary(summary)
      })
      .catch(() => undefined)
      .finally(() => {
        trayRefreshRunning = false
        if (trayRefreshAgain) {
          trayRefreshAgain = false
          refreshTray()
        }
      })
  }
  refreshTray()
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
      void host.setIntervalMs(scanIntervalMs(saved))
      lifecycle?.rebuild()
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
  registerScanIpc({
    readSources() {
      return host.sourceStatuses(readExcludedDirectories(userData))
    },
    readStatus() {
      return lastLedgerStatus
    },
  })
  registerGroupIpc({
    createGroup(name) {
      return host.createGroup(name)
    },
    deleteGroup(groupId) {
      return host.deleteGroup(groupId)
    },
    applyLayout(patch) {
      return host.applyGroupLayout(patch)
    },
  })
  updateHost = createUpdateHost()
  unregisterUpdateIpc = registerUpdateIpc(updateHost)
  updateHost.scheduleAutomaticChecks()

  registerReportIpc({
    resolveTimeZone: readWindowsTimeZone,
    queryReport(query) {
      return host.query(query, readExcludedDirectories(userData))
    },
    unassignedReport(request) {
      return host.unassigned(request, readExcludedDirectories(userData))
    },
    exportBytes(query) {
      return host.exportBytes(query, readExcludedDirectories(userData), new Date().toISOString())
    },
    assignEvents(request) {
      return host.assign(request)
    },
    suppressEvents(request) {
      return host.suppress(request)
    },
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
      void host.settle()
    })
  })
  startCollection = () => {
    void host.start()
  }
  createWindow()
})

app.on('will-quit', (event) => {
  if (quitting || ledgerHost === null) {
    return
  }
  event.preventDefault()
  quitting = true
  const host = ledgerHost
  ledgerHost = null
  unregisterUpdateIpc?.()
  unregisterUpdateIpc = null
  updateHost?.dispose()
  updateHost = null
  void host.close().finally(() => {
    app.quit()
  })
})

app.on('window-all-closed', () => {
  // 关窗只隐藏到托盘。完全退出由托盘「退出」触发。
})

function publishStatus(status: LedgerStatus): void {
  lastLedgerStatus = status
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(scanChannels.status, status)
    }
  }
}

function publishUpdated(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(scanChannels.updated)
    }
  }
  refreshTray()
}

let trayRefreshRunning = false
let trayRefreshAgain = false
let refreshTray = (): void => undefined
