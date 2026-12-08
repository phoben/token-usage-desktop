import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, Menu, powerMonitor } from 'electron'
import { chromeBackground } from '../shared/chrome-color'
import type { LedgerStatus } from '../shared/contracts/ledger-status'
import { scanChannels } from '../shared/contracts/scan-activity'
import { updateChannels } from '../shared/contracts/update-channels'
import { scanIntervalMs } from '../shared/contracts/scan-interval'
import './env-setup'
import { createDevBrowserBridge, type DevBrowserBridge } from './dev-browser-bridge'
import { createGroupChannelHandlers, registerGroupIpc } from './ipc/groups'
import { createReportChannelHandlers, registerReportIpc } from './ipc/report'
import { createScanChannelHandlers, registerScanIpc } from './ipc/scan'
import { createSettingsChannelHandlers, registerSettingsIpc } from './ipc/settings'
import { createUpdateChannelHandlers, registerUpdateIpc } from './ipc/update'
import { registerWindowIpc } from './ipc/window'
import { configureUpdateSessionProxy } from './services/update/update-session-proxy'
import { createUpdateHost } from './services/update/update-host'
import { applyStartupChoice, createAppLifecycle, readStartupEnabled, writeStartupEnabled, trayIcon } from './lifecycle'
import { readExcludedDirectories, writeExcludedDirectories } from './excluded-directories'
import { readScanMode, writeScanMode } from './scan-mode'
import { createLedgerHost, type LedgerHost } from './services/ledger/ledger-host'
import { readWindowsTimeZone } from './services/usage/windows-time-zone'
import { readWindowState, writeWindowState, captureWindowBounds } from './window-state'
import { shouldReloadAfterChildGone, shouldReloadAfterRenderGone } from './renderer-recovery'
import { createWindowVisibilityTracker } from './window-visibility'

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
const devBrowserMode = process.env.TOKEN_USAGE_DEV_BROWSER === '1'
let devBridge: DevBrowserBridge | null = null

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

function createWindow(host: LedgerHost): BrowserWindow {
  const iconPath = windowIconPath()
  const saved = readWindowState(app.getPath('userData'))
  const window = new BrowserWindow({
    width: saved?.bounds.width ?? 1480,
    height: saved?.bounds.height ?? 860,
    ...(saved === null ? {} : { x: saved.bounds.x, y: saved.bounds.y }),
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
  bindWindowVisibility(window, host)
  bindRendererRecovery(window)
  window.once('ready-to-show', () => {
    window.show()
    concealWindowsBorder(window)
    setImmediate(() => {
      startCollection()
      syncCollectionVisibility(host, visibilityTracker.isUserVisible())
    })
  })
  window.on('closed', () => {
    windowsBorderApplied = false
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl !== undefined && devServerUrl.length > 0) {
    void window.loadURL(devServerUrl)
    return window
  }

  void window.loadFile(path.join(mainDir, '../renderer/index.html'))
  return window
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
      return createWindow(host)
    },
    onWindowClosing(window) {
      const saved = readWindowState(userData)
      writeWindowState(userData, {
        bounds: captureWindowBounds(window),
        projectFilter: saved?.projectFilter ?? 'all',
        startDay: saved?.startDay ?? '',
        endDay: saved?.endDay ?? '',
        expandedKeys: saved?.expandedKeys ?? [],
      })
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
  const settingsSource = {
    readStartup: () => readStartupEnabled(userData),
    setStartup(enabled: boolean) {
      return applyStartupChoice(enabled, {
        write: (value: boolean) => {
          writeStartupEnabled(userData, value)
        },
        register: (value: boolean) => {
          app.setLoginItemSettings({ openAtLogin: value })
        },
      })
    },
    readScanMode: () => readScanMode(userData),
    setScanMode(mode: import('../shared/contracts/scan-interval').ScanMode) {
      const saved = writeScanMode(userData, mode)
      void host.setIntervalMs(scanIntervalMs(saved))
      lifecycle?.rebuild()
      return saved
    },
    readExcludedDirectories: () => readExcludedDirectories(userData),
    setExcludedDirectories(directories: readonly string[]) {
      const saved = writeExcludedDirectories(userData, directories)
      publishUpdated()
      return saved
    },
    async chooseExcludedDirectories() {
      if (devBrowserMode) {
        return []
      }
      const picked = await dialog.showOpenDialog({
        title: '选择要排除的工作区',
        properties: ['openDirectory', 'multiSelections'],
      })
      if (picked.canceled) {
        return []
      }
      return picked.filePaths
    },
  }
  const scanSource = {
    readSources() {
      return host.sourceStatuses(readExcludedDirectories(userData))
    },
    readStatus() {
      return lastLedgerStatus
    },
    refreshNow() {
      return host.refreshNow()
    },
  }
  const groupSource = {
    createGroup(name: string) {
      return host.createGroup(name)
    },
    deleteGroup(groupId: string) {
      return host.deleteGroup(groupId)
    },
    applyLayout(patch: import('../shared/contracts/project-groups').ProjectGroupLayoutPatch) {
      return host.applyGroupLayout(patch)
    },
  }
  const reportSource = {
    resolveTimeZone: readWindowsTimeZone,
    queryReport(query: import('../shared/contracts/usage-report').ReportQuery) {
      return host.query(query, readExcludedDirectories(userData))
    },
    sessionsReport(request: import('../shared/contracts/usage-report').SessionListRequest) {
      return host.sessions(request, readExcludedDirectories(userData))
    },
    unassignedReport(request: import('../shared/contracts/usage-report').UnassignedListRequest) {
      return host.unassigned(request, readExcludedDirectories(userData))
    },
    exportBytes(query: import('../shared/contracts/usage-report').ReportQuery) {
      return host.exportBytes(query, readExcludedDirectories(userData), new Date().toISOString())
    },
    assignEvents(request: import('../shared/contracts/desktop-api').AssignmentRequest) {
      return host.assign(request)
    },
    suppressEvents(request: import('../shared/contracts/desktop-api').SuppressUnassignedRequest) {
      return host.suppress(request)
    },
    async chooseExportFile(suggestedFileName: string) {
      if (devBrowserMode) {
        return path.join(app.getPath('temp'), suggestedFileName)
      }
      const picked = await dialog.showSaveDialog({
        title: '导出当前范围',
        defaultPath: suggestedFileName,
        filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
      })
      if (picked.canceled || picked.filePath.length === 0) {
        return null
      }
      return picked.filePath
    },
    async chooseShareImage(fileName: string) {
      const picked = await dialog.showSaveDialog({
        title: '保存分享海报',
        defaultPath: fileName,
        filters: [{ name: 'PNG 图片', extensions: ['png'] }],
      })
      if (picked.canceled || picked.filePath.length === 0) {
        return null
      }
      return picked.filePath
    },
  }

  registerSettingsIpc(settingsSource)
  registerScanIpc(scanSource)
  registerGroupIpc(groupSource)
  await configureUpdateSessionProxy()
  updateHost = createUpdateHost({ runInstallerAndQuit: runInstallerAndQuitForUpdate })
  unregisterUpdateIpc = registerUpdateIpc(updateHost, {
    broadcastChanged(snapshot) {
      devBridge?.broadcast(updateChannels.changed, snapshot)
    },
  })
  updateHost.scheduleAutomaticChecks()
  registerReportIpc(reportSource)

  if (devBrowserMode) {
    devBridge = createDevBrowserBridge({
      ...createSettingsChannelHandlers(settingsSource),
      ...createScanChannelHandlers(scanSource),
      ...createGroupChannelHandlers(groupSource),
      ...createUpdateChannelHandlers(updateHost),
      ...createReportChannelHandlers(reportSource),
    })
    await devBridge.start()
  }

  powerMonitor.on('resume', () => {
    setImmediate(() => {
      void host.settle()
    })
  })
  app.on('child-process-gone', (_event, details) => {
    if (!shouldReloadAfterChildGone(details)) {
      return
    }
    console.error('child-process-gone', details.type, details.reason)
    reloadVisibleWindows()
  })
  startCollection = () => {
    void host.start()
  }
  if (devBrowserMode) {
    startCollection()
  } else {
    createWindow(host)
  }
})



function runInstallerAndQuitForUpdate(installerPath: string): void {
  if (process.platform !== 'win32') {
    throw new Error('更新安装仅支持 Windows')
  }
  quitting = true
  const host = ledgerHost
  ledgerHost = null
  const launch = (): void => {
    const child = spawn(installerPath, ['/S', '--force-run'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    child.unref()
    app.quit()
  }
  if (host === null) {
    launch()
    return
  }
  void host.close().finally(launch)
}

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
  const bridge = devBridge
  devBridge = null
  void (bridge === null ? Promise.resolve() : bridge.stop()).finally(() => {
    void host.close().finally(() => {
      app.quit()
    })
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
  devBridge?.broadcast(scanChannels.status, status)
}

function publishUpdated(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && window.isVisible() && !window.isMinimized()) {
      window.webContents.send(scanChannels.updated)
    }
  }
  devBridge?.broadcast(scanChannels.updated)
  if (visibilityTracker.isUserVisible()) {
    refreshTray()
  }
}

let trayRefreshRunning = false
let trayRefreshAgain = false
let refreshTray = (): void => undefined
const visibilityTracker = createWindowVisibilityTracker()

function syncCollectionVisibility(host: LedgerHost, visible: boolean): void {
  void host.setCollectionActive(visible)
  void host.setUiVisible(visible)
  if (visible) {
    publishUpdated()
    refreshTray()
  }
}

function bindWindowVisibility(window: BrowserWindow, host: LedgerHost): void {
  visibilityTracker.bind(window)
  const update = (): void => {
    syncCollectionVisibility(host, visibilityTracker.isUserVisible())
  }
  window.on('show', update)
  window.on('hide', update)
  window.on('minimize', update)
  window.on('restore', update)
  window.on('closed', () => {
    void host.setCollectionActive(false)
    void host.setUiVisible(false)
  })
  visibilityTracker.onBecameVisible(() => {
    syncCollectionVisibility(host, true)
  })
  update()
}

function bindRendererRecovery(window: BrowserWindow): void {
  window.webContents.on('render-process-gone', (_event, details) => {
    if (!shouldReloadAfterRenderGone(details)) {
      return
    }
    console.error('render-process-gone', details.reason, details.exitCode)
    reloadWindow(window)
  })
  window.webContents.on('unresponsive', () => {
    console.error('webContents unresponsive')
  })
}

function reloadVisibleWindows(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && window.isVisible() && !window.isMinimized()) {
      reloadWindow(window)
    }
  }
}

function reloadWindow(window: BrowserWindow): void {
  if (window.isDestroyed()) {
    return
  }
  const contents = window.webContents
  if (contents.isDestroyed()) {
    return
  }
  try {
    const currentUrl = contents.getURL()
    if (currentUrl.length > 0) {
      void contents.loadURL(currentUrl)
      return
    }
    contents.reload()
  } catch (error) {
    console.error(error)
  }
}
