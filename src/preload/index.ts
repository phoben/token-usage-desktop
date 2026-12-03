import { contextBridge, ipcRenderer } from 'electron'
import type { AssignmentRequest, DesktopApi, ExportResult } from '../shared/contracts/desktop-api'
import { reportChannels } from '../shared/contracts/report-channels'
import { settingsChannels } from '../shared/contracts/settings-channels'
import type { ReportQuery } from '../shared/contracts/usage-report'
import { windowChannels } from '../shared/contracts/window-channels'

const api: DesktopApi = {
  window: {
    minimize: () => ipcRenderer.invoke(windowChannels.minimize),
    toggleMaximize: () => ipcRenderer.invoke(windowChannels.toggleMaximize),
    close: () => ipcRenderer.invoke(windowChannels.close),
  },
  report: {
    query: (request: ReportQuery) => ipcRenderer.invoke(reportChannels.query, request),
    assign: (request: AssignmentRequest) => ipcRenderer.invoke(reportChannels.assign, request),
    export: (request: ReportQuery): Promise<ExportResult | null> => ipcRenderer.invoke(reportChannels.export, request),
  },
  settings: {
    readStartup: () => ipcRenderer.invoke(settingsChannels.readStartup),
    setStartup: (enabled: boolean) => ipcRenderer.invoke(settingsChannels.setStartup, enabled),
  },
}

contextBridge.exposeInMainWorld('api', api)
