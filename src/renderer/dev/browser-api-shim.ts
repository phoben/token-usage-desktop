import type { DesktopApi, ExportResult, ShareImageRequest } from '@shared/contracts/desktop-api'
import { isLedgerStatus, type LedgerStatus } from '@shared/contracts/ledger-status'
import { devBrowserBridgeDefaultPort, devBrowserBridgePaths } from '@shared/contracts/dev-browser'
import { groupChannels } from '@shared/contracts/group-channels'
import { reportChannels } from '@shared/contracts/report-channels'
import { scanChannels } from '@shared/contracts/scan-activity'
import type { ScanMode } from '@shared/contracts/scan-interval'
import { settingsChannels } from '@shared/contracts/settings-channels'
import type { ProjectGroupLayoutPatch } from '@shared/contracts/project-groups'
import type { ReportQuery, UnassignedItem, UnassignedListRequest } from '@shared/contracts/usage-report'
import type { ToolSourceStatus } from '@shared/contracts/source-status'
import { isUpdateSnapshot, updateChannels } from '@shared/contracts/update-channels'
import type { UpdateCheckSource, UpdateSnapshot } from '@shared/contracts/update-state'
import type { AssignmentRequest, SuppressUnassignedRequest } from '@shared/contracts/desktop-api'
import { PROJECT_REPOSITORY_URL } from '@shared/contracts/project-links'

const bridgePort =
  typeof import.meta.env.VITE_DEV_BROWSER_BRIDGE_PORT === 'string' && import.meta.env.VITE_DEV_BROWSER_BRIDGE_PORT.length > 0
    ? import.meta.env.VITE_DEV_BROWSER_BRIDGE_PORT
    : String(devBrowserBridgeDefaultPort)
const bridgeBase = `http://127.0.0.1:${bridgePort}`

async function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  const response = await fetch(`${bridgeBase}${devBrowserBridgePaths.invoke}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, payload }),
  })
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('ok' in body)) {
    throw new Error('调试桥响应无效')
  }
  if ((body as { ok: boolean }).ok !== true) {
    const message = 'message' in body && typeof (body as { message: unknown }).message === 'string' ? (body as { message: string }).message : '调用失败'
    throw new Error(message)
  }
  return (body as unknown as { result: T }).result
}

const statusListeners = new Set<(status: LedgerStatus) => void>()
const updatedListeners = new Set<() => void>()
const updateSnapshotListeners = new Set<(snapshot: UpdateSnapshot) => void>()
let eventSource: EventSource | null = null

function ensureEventSource(): EventSource {
  if (eventSource !== null) {
    return eventSource
  }
  const source = new EventSource(`${bridgeBase}${devBrowserBridgePaths.events}`)
  source.addEventListener(scanChannels.status, (event) => {
    let data: unknown = null
    if (event instanceof MessageEvent && typeof event.data === 'string' && event.data.length > 0) {
      try {
        data = JSON.parse(event.data) as unknown
      } catch {
        data = null
      }
    }
    if (!isLedgerStatus(data)) {
      return
    }
    for (const listener of statusListeners) {
      listener(data)
    }
  })
  source.addEventListener(scanChannels.updated, () => {
    for (const listener of updatedListeners) {
      listener()
    }
  })
  source.addEventListener(updateChannels.changed, (event) => {
    let data: unknown = null
    if (event instanceof MessageEvent && typeof event.data === 'string' && event.data.length > 0) {
      try {
        data = JSON.parse(event.data) as unknown
      } catch {
        data = null
      }
    }
    if (!isUpdateSnapshot(data)) {
      return
    }
    for (const listener of updateSnapshotListeners) {
      listener(data)
    }
  })
  eventSource = source
  return source
}

const api: DesktopApi = {
  window: {
    minimize: () => Promise.resolve(),
    toggleMaximize: () => Promise.resolve(),
    close: () => Promise.resolve(),
    isShown: () => Promise.resolve(true),
    isActive: () => Promise.resolve(true),
    readState: () => Promise.resolve(null),
    saveState: () => Promise.resolve(),
    setBackground: () => Promise.resolve(),
    openRepository: () => {
      window.open(PROJECT_REPOSITORY_URL, '_blank', 'noopener,noreferrer')
      return Promise.resolve()
    },
  },
  report: {
    query: (request: ReportQuery) => invoke(reportChannels.query, request),
    sessions: (request) => invoke(reportChannels.sessions, request),
    unassigned: (request: UnassignedListRequest) => invoke<readonly UnassignedItem[]>(reportChannels.unassigned, request),
    assign: (request: AssignmentRequest) => invoke<void>(reportChannels.assign, request),
    suppress: (request: SuppressUnassignedRequest) => invoke<void>(reportChannels.suppress, request),
    export: (request: ReportQuery) => invoke<ExportResult | null>(reportChannels.export, request),
    saveImage: (request: ShareImageRequest) => downloadShareImage(request),
  },
  groups: {
    create: (name: string) => invoke<string>(groupChannels.create, { name }),
    delete: (groupId: string) => invoke<void>(groupChannels.delete, { groupId }),
    applyLayout: (patch: ProjectGroupLayoutPatch) => invoke<void>(groupChannels.applyLayout, patch),
  },
  scan: {
    onStatus: (listener) => {
      ensureEventSource()
      statusListeners.add(listener)
      return () => {
        statusListeners.delete(listener)
      }
    },
    onUpdated: (listener) => {
      ensureEventSource()
      updatedListeners.add(listener)
      return () => {
        updatedListeners.delete(listener)
      }
    },
    readStatus: () => invoke<LedgerStatus | null>(scanChannels.readStatus),
    readSources: () => invoke<readonly ToolSourceStatus[]>(scanChannels.sources),
    refreshNow: () => invoke<void>(scanChannels.refresh),
  },
  settings: {
    readStartup: () => invoke<boolean>(settingsChannels.readStartup),
    setStartup: (enabled: boolean) => invoke<boolean>(settingsChannels.setStartup, enabled),
    readScanMode: () => invoke<ScanMode>(settingsChannels.readScanMode),
    setScanMode: (mode: ScanMode) => invoke<ScanMode>(settingsChannels.setScanMode, mode),
    readExcludedDirectories: () => invoke<readonly string[]>(settingsChannels.readExcludedDirectories),
    setExcludedDirectories: (directories: readonly string[]) => invoke<readonly string[]>(settingsChannels.setExcludedDirectories, directories),
    chooseExcludedDirectories: () => invoke<readonly string[]>(settingsChannels.chooseExcludedDirectories),
  },
  update: {
    state: () => invoke<UpdateSnapshot>(updateChannels.state),
    check: (source: UpdateCheckSource) => invoke<void>(updateChannels.check, { source }),
    install: () => invoke<void>(updateChannels.install),
    onChanged: (listener) => {
      ensureEventSource()
      updateSnapshotListeners.add(listener)
      return () => {
        updateSnapshotListeners.delete(listener)
      }
    },
  },
}

function downloadShareImage(request: ShareImageRequest): Promise<ExportResult> {
  const copy = new Uint8Array(request.bytes.byteLength)
  copy.set(request.bytes)
  const url = URL.createObjectURL(new Blob([copy], { type: 'image/png' }))
  const link = document.createElement('a')
  link.href = url
  link.download = request.fileName
  link.click()
  URL.revokeObjectURL(url)
  return Promise.resolve({ fileName: request.fileName })
}

Object.assign(window, { api })

console.info('[dev:browser] 已注入 window.api，经 HTTP 桥连接主进程')