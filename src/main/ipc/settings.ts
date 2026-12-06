import { ipcMain } from 'electron'
import { parseScanMode, type ScanMode } from '../../shared/contracts/scan-interval'
import { settingsChannels } from '../../shared/contracts/settings-channels'

export type SettingsSource = {
  readStartup(): boolean
  setStartup(enabled: boolean): boolean
  readScanMode(): ScanMode
  setScanMode(mode: ScanMode): ScanMode
  readExcludedDirectories(): readonly string[]
  setExcludedDirectories(directories: readonly string[]): readonly string[]
  chooseExcludedDirectories(): Promise<readonly string[]>
}

export function createSettingsChannelHandlers(
  source: SettingsSource,
): Readonly<Record<string, (payload: unknown) => unknown | Promise<unknown>>> {
  return {
    [settingsChannels.readStartup]: () => source.readStartup(),
    [settingsChannels.setStartup]: (payload: unknown) => source.setStartup(parseEnabled(payload)),
    [settingsChannels.readScanMode]: () => source.readScanMode(),
    [settingsChannels.setScanMode]: (payload: unknown) => source.setScanMode(parseScanMode(payload)),
    [settingsChannels.readExcludedDirectories]: () => source.readExcludedDirectories(),
    [settingsChannels.setExcludedDirectories]: (payload: unknown) => source.setExcludedDirectories(parseDirectories(payload)),
    [settingsChannels.chooseExcludedDirectories]: () => source.chooseExcludedDirectories(),
  }
}

export function registerSettingsIpc(source: SettingsSource): void {
  const handlers = createSettingsChannelHandlers(source)
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, payload: unknown) => handler(payload))
  }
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
