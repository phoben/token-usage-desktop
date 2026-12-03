import { contextBridge, ipcRenderer } from 'electron'
import type { AssignmentRequest, DesktopApi } from '../shared/contracts/desktop-api'
import { reportChannels } from '../shared/contracts/report-channels'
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
  },
}

contextBridge.exposeInMainWorld('api', api)
