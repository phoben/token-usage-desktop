import { ipcMain } from 'electron'
import type { LedgerStatus } from '../../shared/contracts/ledger-status'
import { scanChannels } from '../../shared/contracts/scan-activity'
import { isToolSourceStatusList } from '../../shared/contracts/source-status'

export type ScanSource = {
  readSources(): Promise<readonly unknown[]>
  readStatus(): LedgerStatus | null
  refreshNow(): Promise<void>
}

export function createScanChannelHandlers(
  source: ScanSource,
): Readonly<Record<string, (payload: unknown) => unknown | Promise<unknown>>> {
  return {
    [scanChannels.sources]: () => source.readSources(),
    [scanChannels.readStatus]: () => source.readStatus(),
    [scanChannels.refresh]: () => source.refreshNow(),
  }
}

export function registerScanIpc(source: ScanSource): void {
  const handlers = createScanChannelHandlers(source)
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, payload: unknown) => handler(payload))
  }
}

export function parseSourceStatuses(value: unknown): readonly import('../../shared/contracts/source-status').ToolSourceStatus[] {
  if (!isToolSourceStatusList(value)) {
    throw new Error('数据来源状态没有读出')
  }
  return value
}