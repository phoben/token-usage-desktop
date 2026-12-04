import { BrowserWindow, ipcMain } from 'electron'
import { isUpdateCheckPayload, updateChannels } from '../../shared/contracts/update-channels'
import type { UpdateSnapshot } from '../../shared/contracts/update-state'
import type { UpdateCheckSource } from '../../shared/contracts/update-state'

export function registerUpdateIpc(source: {
  snapshot(): UpdateSnapshot
  check(source: UpdateCheckSource): Promise<void>
  install(): Promise<void>
  onChanged(listener: (snapshot: UpdateSnapshot) => void): () => void
}): () => void {
  const unsubscribe = source.onChanged((snapshot) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send(updateChannels.changed, snapshot)
      }
    }
  })

  ipcMain.handle(updateChannels.state, (): UpdateSnapshot => source.snapshot())
  ipcMain.handle(updateChannels.check, async (_event, payload: unknown): Promise<void> => {
    if (!isUpdateCheckPayload(payload)) {
      throw new Error('更新检查参数无效')
    }
    await source.check(payload.source)
  })
  ipcMain.handle(updateChannels.install, async (): Promise<void> => {
    await source.install()
  })

  return unsubscribe
}