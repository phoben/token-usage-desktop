import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { windowChannels } from '../../shared/contracts/window-channels'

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

export function registerWindowIpc(): void {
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
    return senderWindow(event)?.isVisible() ?? false
  })
}
