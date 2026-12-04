import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { isBackfillProgress, type BackfillProgress } from '../shared/contracts/backfill-progress'
import { isScanActivity, scanChannels, type ScanActivity } from '../shared/contracts/scan-activity'
import type { ScanMode } from '../shared/contracts/scan-interval'
import type { AssignmentRequest, DesktopApi, ExportResult, SuppressUnassignedRequest } from '../shared/contracts/desktop-api'
import { groupChannels } from '../shared/contracts/group-channels'
import { reportChannels } from '../shared/contracts/report-channels'
import type { ProjectGroupLayoutPatch } from '../shared/contracts/project-groups'
import type { ReportQuery, UnassignedItem, UnassignedListRequest } from '../shared/contracts/usage-report'
import { settingsChannels } from '../shared/contracts/settings-channels'
import { windowChannels } from '../shared/contracts/window-channels'

const api: DesktopApi = {
  window: {
    minimize: () => ipcRenderer.invoke(windowChannels.minimize),
    toggleMaximize: () => ipcRenderer.invoke(windowChannels.toggleMaximize),
    close: () => ipcRenderer.invoke(windowChannels.close),
    isShown: () => ipcRenderer.invoke(windowChannels.shown),
    setBackground: (theme: 'light' | 'dark') => ipcRenderer.invoke(windowChannels.background, theme),
  },
  report: {
    query: (request: ReportQuery) => ipcRenderer.invoke(reportChannels.query, request),
    unassigned: (request: UnassignedListRequest): Promise<readonly UnassignedItem[]> =>
      ipcRenderer.invoke(reportChannels.unassigned, request),
    assign: (request: AssignmentRequest) => ipcRenderer.invoke(reportChannels.assign, request),
    suppress: (request: SuppressUnassignedRequest) => ipcRenderer.invoke(reportChannels.suppress, request),
    export: (request: ReportQuery): Promise<ExportResult | null> => ipcRenderer.invoke(reportChannels.export, request),
  },
  groups: {
    create: (name: string) => ipcRenderer.invoke(groupChannels.create, { name }),
    delete: (groupId: string) => ipcRenderer.invoke(groupChannels.delete, { groupId }),
    applyLayout: (patch: ProjectGroupLayoutPatch) => ipcRenderer.invoke(groupChannels.applyLayout, patch),
  },
  scan: {
    onActivity: (listener) => subscribeActivity(listener),
    onUpdated: (listener) => subscribeUpdated(listener),
    onBackfill: (listener) => subscribeBackfill(listener),
    readSources: () => ipcRenderer.invoke(scanChannels.sources),
  },
  settings: {
    readStartup: () => ipcRenderer.invoke(settingsChannels.readStartup),
    setStartup: (enabled: boolean) => ipcRenderer.invoke(settingsChannels.setStartup, enabled),
    readScanMode: () => ipcRenderer.invoke(settingsChannels.readScanMode),
    setScanMode: (mode: ScanMode) => ipcRenderer.invoke(settingsChannels.setScanMode, mode),
    readExcludedDirectories: (): Promise<readonly string[]> => ipcRenderer.invoke(settingsChannels.readExcludedDirectories),
    setExcludedDirectories: (directories: readonly string[]): Promise<readonly string[]> =>
      ipcRenderer.invoke(settingsChannels.setExcludedDirectories, directories),
    chooseExcludedDirectories: (): Promise<readonly string[]> => ipcRenderer.invoke(settingsChannels.chooseExcludedDirectories),
  },
}

contextBridge.exposeInMainWorld('api', api)

function subscribeActivity(listener: (activity: ScanActivity) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, value: unknown): void => {
    if (isScanActivity(value)) {
      listener(value)
    }
  }
  ipcRenderer.on(scanChannels.activity, wrapped)
  return () => {
    ipcRenderer.removeListener(scanChannels.activity, wrapped)
  }
}

function subscribeBackfill(listener: (progress: BackfillProgress) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, value: unknown): void => {
    if (isBackfillProgress(value)) {
      listener(value)
    }
  }
  ipcRenderer.on(scanChannels.backfill, wrapped)
  return () => {
    ipcRenderer.removeListener(scanChannels.backfill, wrapped)
  }
}

function subscribeUpdated(listener: () => void): () => void {
  const wrapped = (): void => {
    listener()
  }
  ipcRenderer.on(scanChannels.updated, wrapped)
  return () => {
    ipcRenderer.removeListener(scanChannels.updated, wrapped)
  }
}
