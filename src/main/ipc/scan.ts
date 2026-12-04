import { ipcMain } from 'electron'
import { scanChannels } from '../../shared/contracts/scan-activity'
import { isToolSourceStatusList } from '../../shared/contracts/source-status'

type ScanSource = {
  readSources(): Promise<readonly unknown[]>
}

export function registerScanIpc(source: ScanSource): void {
  ipcMain.handle(scanChannels.sources, (): Promise<readonly unknown[]> => source.readSources())
}

export function parseSourceStatuses(value: unknown): readonly import('../../shared/contracts/source-status').ToolSourceStatus[] {
  if (!isToolSourceStatusList(value)) {
    throw new Error('数据来源状态没有读出')
  }
  return value
}