import { BrowserWindow, ipcMain } from 'electron'
import { deriveLedgerStatus, type LedgerStatus } from '../../shared/contracts/ledger-status'
import { scanChannels } from '../../shared/contracts/scan-activity'

export type ScanStandIn = {
  setStatus(status: LedgerStatus): void
  snapshot(): LedgerStatus
}

export function registerScanStandIn(initial?: LedgerStatus): ScanStandIn {
  let status = initial ?? deriveLedgerStatus({ activity: 'idle', backfill: null, reading: false })

  ipcMain.handle(scanChannels.sources, () => Promise.resolve([]))
  ipcMain.handle(scanChannels.readStatus, () => status)

  return {
    setStatus(next) {
      status = next
      broadcast(status)
    },
    snapshot() {
      return status
    },
  }
}

function broadcast(status: LedgerStatus): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(scanChannels.status, status)
    }
  }
}