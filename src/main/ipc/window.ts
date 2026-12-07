import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { contentThemeColor } from '../../shared/chrome-color'
import { PROJECT_REPOSITORY_URL } from '../../shared/contracts/project-links'
import { windowChannels } from '../../shared/contracts/window-channels'
import { captureWindowBounds, readWindowState, writeWindowState, type PersistedWindowState } from '../window-state'

function assertNoPayload(args: readonly unknown[]): void {
  if (args.length > 0) {
    throw new Error('窗口操作不接受参数')
  }
}

function senderWindow(event: IpcMainInvokeEvent): BrowserWindow | null {
  const window = BrowserWindow.fromWebContents(event.sender)
  if (window === null || window.isDestroyed()) {
    return null
  }
  return window
}

function isUserVisible(window: BrowserWindow): boolean {
  return !window.isDestroyed() && window.isVisible() && !window.isMinimized()
}

export function registerWindowIpc(saveUiState?: (state: Omit<PersistedWindowState, 'bounds'>) => void): void {
  ipcMain.handle(windowChannels.minimize, (event, ...args: unknown[]) => {
    assertNoPayload(args)
    senderWindow(event)?.minimize()
  })

  ipcMain.handle(windowChannels.toggleMaximize, (event, ...args: unknown[]) => {
    assertNoPayload(args)
    const window = senderWindow(event)
    if (window === null) {
      return
    }
    if (window.isMaximized()) {
      window.unmaximize()
      return
    }
    window.maximize()
  })

  ipcMain.handle(windowChannels.close, (event, ...args: unknown[]) => {
    assertNoPayload(args)
    senderWindow(event)?.close()
  })

  ipcMain.handle(windowChannels.shown, (event, ...args: unknown[]): boolean => {
    assertNoPayload(args)
    const window = senderWindow(event)
    return window === null ? false : isUserVisible(window)
  })

  ipcMain.handle(windowChannels.active, (event, ...args: unknown[]): boolean => {
    assertNoPayload(args)
    const window = senderWindow(event)
    return window === null ? false : isUserVisible(window)
  })

  ipcMain.handle(windowChannels.readState, (_event, ...args: unknown[]): PersistedWindowState | null => {
    assertNoPayload(args)
    return readWindowState(app.getPath('userData'))
  })

  ipcMain.handle(windowChannels.saveState, (event, ...args: unknown[]): void => {
    if (args.length !== 1) {
      throw new Error('窗口状态无效')
    }
    const window = senderWindow(event)
    if (window === null) {
      return
    }
    const payload = parseUiState(args[0])
    const existing = readWindowState(app.getPath('userData'))
    writeWindowState(app.getPath('userData'), {
      bounds: captureWindowBounds(window),
      projectFilter: payload.projectFilter,
      startDay: payload.startDay,
      endDay: payload.endDay,
      expandedKeys: payload.expandedKeys,
    })
    saveUiState?.(payload)
    if (existing !== null) {
      const [width, height] = window.getSize()
      const [x, y] = window.getPosition()
      if (
        existing.bounds.x !== (x ?? 0) ||
        existing.bounds.y !== (y ?? 0) ||
        existing.bounds.width !== width ||
        existing.bounds.height !== height
      ) {
        writeWindowState(app.getPath('userData'), {
          bounds: { x: x ?? 0, y: y ?? 0, width: width ?? existing.bounds.width, height: height ?? existing.bounds.height },
          projectFilter: payload.projectFilter,
          startDay: payload.startDay,
          endDay: payload.endDay,
          expandedKeys: payload.expandedKeys,
        })
      }
    }
  })

  ipcMain.handle(windowChannels.background, (event, ...args: unknown[]) => {
    const theme = args[0]
    const color = args.length === 1 ? contentThemeColor(theme) : null
    if (color === null) {
      throw new Error('窗口底色无效')
    }
    senderWindow(event)?.setBackgroundColor(color)
  })

  ipcMain.handle(windowChannels.openRepository, async (_event, ...args: unknown[]) => {
    assertNoPayload(args)
    await shell.openExternal(PROJECT_REPOSITORY_URL)
  })
}

function parseUiState(value: unknown): Omit<PersistedWindowState, 'bounds'> {
  if (typeof value !== 'object' || value === null) {
    throw new Error('窗口状态无效')
  }
  const record = value as Record<string, unknown>
  if (typeof record.projectFilter !== 'string' || typeof record.startDay !== 'string' || typeof record.endDay !== 'string') {
    throw new Error('窗口状态无效')
  }
  if (!Array.isArray(record.expandedKeys) || !record.expandedKeys.every((item) => typeof item === 'string')) {
    throw new Error('窗口状态无效')
  }
  return {
    projectFilter: record.projectFilter,
    startDay: record.startDay,
    endDay: record.endDay,
    expandedKeys: record.expandedKeys,
  }
}