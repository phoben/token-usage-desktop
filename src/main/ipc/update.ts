import { BrowserWindow, ipcMain } from 'electron'
import { isUpdateCheckPayload, updateChannels } from '../../shared/contracts/update-channels'
import type { UpdateSnapshot } from '../../shared/contracts/update-state'
import type { UpdateCheckSource } from '../../shared/contracts/update-state'

export type UpdateSource = {
  snapshot(): UpdateSnapshot
  check(source: UpdateCheckSource): Promise<void>
  install(): Promise<void>
  onChanged(listener: (snapshot: UpdateSnapshot) => void): () => void
}

export function createUpdateChannelHandlers(
  source: UpdateSource,
): Readonly<Record<string, (payload: unknown) => unknown | Promise<unknown>>> {
  return {
    [updateChannels.state]: () => source.snapshot(),
    [updateChannels.check]: async (payload: unknown): Promise<void> => {
      if (!isUpdateCheckPayload(payload)) {
        throw new Error('更新检查参数无效')
      }
      await source.check(payload.source)
    },
    [updateChannels.install]: async (): Promise<void> => {
      await source.install()
    },
  }
}

export function registerUpdateIpc(
  source: UpdateSource,
  options?: { broadcastChanged?: (snapshot: UpdateSnapshot) => void },
): () => void {
  const unsubscribe = source.onChanged((snapshot) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send(updateChannels.changed, snapshot)
      }
    }
    options?.broadcastChanged?.(snapshot)
  })

  const handlers = createUpdateChannelHandlers(source)
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, payload: unknown) => handler(payload))
  }

  return unsubscribe
}