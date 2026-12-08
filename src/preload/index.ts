import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { isLedgerStatus, type LedgerStatus } from '../shared/contracts/ledger-status'
import { scanChannels } from '../shared/contracts/scan-activity'
import type { ScanMode } from '../shared/contracts/scan-interval'
import type { AssignmentRequest, DesktopApi, ExportResult, ShareImageRequest, SuppressUnassignedRequest } from '../shared/contracts/desktop-api'
import { groupChannels } from '../shared/contracts/group-channels'
import { reportChannels } from '../shared/contracts/report-channels'
import type { ProjectGroupLayoutPatch } from '../shared/contracts/project-groups'
import type { ReportQuery, SessionListRequest, UnassignedItem, UnassignedListRequest } from '../shared/contracts/usage-report'
import { settingsChannels } from '../shared/contracts/settings-channels'
import { isUpdateSnapshot, updateChannels } from '../shared/contracts/update-channels'
import type { UpdateCheckSource, UpdateSnapshot } from '../shared/contracts/update-state'
import { windowChannels } from '../shared/contracts/window-channels'

const api: DesktopApi = {
  window: {
    minimize: () => ipcRenderer.invoke(windowChannels.minimize),
    toggleMaximize: () => ipcRenderer.invoke(windowChannels.toggleMaximize),
    close: () => ipcRenderer.invoke(windowChannels.close),
    isShown: () => ipcRenderer.invoke(windowChannels.shown),
    isActive: () => ipcRenderer.invoke(windowChannels.active),
    readState: () => ipcRenderer.invoke(windowChannels.readState),
    saveState: (state: {
      projectFilter: string
      startDay: string
      endDay: string
      expandedKeys: readonly string[]
    }) => ipcRenderer.invoke(windowChannels.saveState, state),
    setBackground: (theme: 'light' | 'dark') => ipcRenderer.invoke(windowChannels.background, theme),
    openRepository: () => ipcRenderer.invoke(windowChannels.openRepository),
  },
  report: {
    query: (request: ReportQuery) => ipcRenderer.invoke(reportChannels.query, request),
    sessions: (request: SessionListRequest) => ipcRenderer.invoke(reportChannels.sessions, request),
    unassigned: (request: UnassignedListRequest): Promise<readonly UnassignedItem[]> =>
      ipcRenderer.invoke(reportChannels.unassigned, request),
    assign: (request: AssignmentRequest) => ipcRenderer.invoke(reportChannels.assign, request),
    suppress: (request: SuppressUnassignedRequest) => ipcRenderer.invoke(reportChannels.suppress, request),
    export: (request: ReportQuery): Promise<ExportResult | null> => ipcRenderer.invoke(reportChannels.export, request),
    saveImage: (request: ShareImageRequest): Promise<ExportResult | null> => ipcRenderer.invoke(reportChannels.saveImage, request),
  },
  groups: {
    create: (name: string) => ipcRenderer.invoke(groupChannels.create, { name }),
    delete: (groupId: string) => ipcRenderer.invoke(groupChannels.delete, { groupId }),
    applyLayout: (patch: ProjectGroupLayoutPatch) => ipcRenderer.invoke(groupChannels.applyLayout, patch),
  },
  scan: {
    onStatus: (listener) => subscribeStatus(listener),
    onUpdated: (listener) => subscribeUpdated(listener),
    readStatus: () => ipcRenderer.invoke(scanChannels.readStatus) as Promise<LedgerStatus | null>,
    readSources: () => ipcRenderer.invoke(scanChannels.sources),
    refreshNow: () => ipcRenderer.invoke(scanChannels.refresh),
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
  update: {
    state: (): Promise<UpdateSnapshot> => ipcRenderer.invoke(updateChannels.state),
    check: (source: UpdateCheckSource) => ipcRenderer.invoke(updateChannels.check, { source }),
    install: () => ipcRenderer.invoke(updateChannels.install),
    onChanged: (listener) => subscribeUpdateSnapshot(listener),
  },
}

contextBridge.exposeInMainWorld('api', api)

function subscribeStatus(listener: (status: LedgerStatus) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, value: unknown): void => {
    if (isLedgerStatus(value)) {
      listener(value)
    }
  }
  ipcRenderer.on(scanChannels.status, wrapped)
  return () => {
    ipcRenderer.removeListener(scanChannels.status, wrapped)
  }
}

function subscribeUpdateSnapshot(listener: (snapshot: UpdateSnapshot) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, value: unknown): void => {
    if (isUpdateSnapshot(value)) {
      listener(value)
    }
  }
  ipcRenderer.on(updateChannels.changed, wrapped)
  return () => {
    ipcRenderer.removeListener(updateChannels.changed, wrapped)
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
