import { ipcMain } from 'electron'
import { settingsChannels } from '../../shared/contracts/settings-channels'

export function registerSettingsIpc(source: {
  readStartup(): boolean
  setStartup(enabled: boolean): boolean
}): void {
  ipcMain.handle(settingsChannels.readStartup, (): boolean => source.readStartup())
  ipcMain.handle(settingsChannels.setStartup, (_event, payload: unknown): boolean => source.setStartup(parseEnabled(payload)))
}

function parseEnabled(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new Error('开机启动设置无效')
  }
  return value
}
