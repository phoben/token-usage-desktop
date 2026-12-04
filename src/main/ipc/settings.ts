import { ipcMain } from 'electron'
import { parseScanMode, type ScanMode } from '../../shared/contracts/scan-interval'
import { settingsChannels } from '../../shared/contracts/settings-channels'

export function registerSettingsIpc(source: {
  readStartup(): boolean
  setStartup(enabled: boolean): boolean
  readScanMode(): ScanMode
  setScanMode(mode: ScanMode): ScanMode
  readExcludedDirectories(): readonly string[]
  setExcludedDirectories(directories: readonly string[]): readonly string[]
  chooseExcludedDirectories(): Promise<readonly string[]>
}): void {
  ipcMain.handle(settingsChannels.readStartup, (): boolean => source.readStartup())
  ipcMain.handle(settingsChannels.setStartup, (_event, payload: unknown): boolean => source.setStartup(parseEnabled(payload)))
  ipcMain.handle(settingsChannels.readScanMode, (): ScanMode => source.readScanMode())
  ipcMain.handle(settingsChannels.setScanMode, (_event, payload: unknown): ScanMode => source.setScanMode(parseScanMode(payload)))
  ipcMain.handle(settingsChannels.readExcludedDirectories, (): readonly string[] => source.readExcludedDirectories())
  ipcMain.handle(settingsChannels.setExcludedDirectories, (_event, payload: unknown): readonly string[] =>
    source.setExcludedDirectories(parseDirectories(payload)),
  )
  ipcMain.handle(settingsChannels.chooseExcludedDirectories, (): Promise<readonly string[]> => source.chooseExcludedDirectories())
}

function parseDirectories(value: unknown): readonly string[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw new Error('排除目录无效')
  }
  if (!value.every((item) => typeof item === 'string' && item.length > 0 && item.length <= 1024)) {
    throw new Error('排除目录无效')
  }
  return value
}

function parseEnabled(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new Error('开机启动设置无效')
  }
  return value
}
