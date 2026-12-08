import path from 'node:path'
import { MessageChannel, Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import type { AssignmentRequest, SuppressUnassignedRequest } from '../../../shared/contracts/desktop-api'
import type { LedgerStatus } from '../../../shared/contracts/ledger-status'
import type { ProjectGroupLayoutPatch } from '../../../shared/contracts/project-groups'
import type {
  ReportQuery,
  ReportSessionNode,
  SessionListRequest,
  UnassignedItem,
  UnassignedListRequest,
  UsageReport,
} from '../../../shared/contracts/usage-report'
import { isToolSourceStatusList, type ToolSourceStatus } from '../../../shared/contracts/source-status'
import { readTraySummary, type TraySummary } from '../../tray-summary'
import { isLedgerNotice, type LedgerNotice, type LedgerRequest, type LedgerResponse } from './protocol'

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never

export type LedgerHost = {
  open(userData: string): Promise<void>
  query(query: ReportQuery, excludedDirectories: readonly string[]): Promise<UsageReport>
  sessions(request: SessionListRequest, excludedDirectories: readonly string[]): Promise<readonly ReportSessionNode[]>
  unassigned(request: UnassignedListRequest, excludedDirectories: readonly string[]): Promise<readonly UnassignedItem[]>
  exportBytes(query: ReportQuery, excludedDirectories: readonly string[], exportedAt: string): Promise<Uint8Array>
  assign(request: AssignmentRequest): Promise<void>
  suppress(request: SuppressUnassignedRequest): Promise<void>
  createGroup(name: string): Promise<string>
  deleteGroup(groupId: string): Promise<void>
  applyGroupLayout(patch: ProjectGroupLayoutPatch): Promise<void>
  setIntervalMs(intervalMs: number): Promise<void>
  setCollectionActive(active: boolean): Promise<void>
  setUiVisible(visible: boolean): Promise<void>
  summary(): Promise<TraySummary>
  sourceStatuses(excludedDirectories: readonly string[]): Promise<readonly ToolSourceStatus[]>
  start(): Promise<void>
  refreshNow(): Promise<void>
  settle(): Promise<void>
  stop(): Promise<void>
  rebuildParser(): Promise<void>
  close(): Promise<void>
}

type Waiter = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

export function createLedgerHost(listeners: {
  onStatus: (status: LedgerStatus) => void
  onUpdated: () => void
}): LedgerHost {
  const directory = path.dirname(fileURLToPath(import.meta.url))
  const ledger = new Worker(path.join(directory, 'ledger-worker.js'))
  let parser = spawnParser(directory)

  const waiters = new Map<number, Waiter>()
  let nextId = 0
  let failed: Error | null = null
  let rebuildingParser = false

  ledger.on('message', (message: LedgerResponse | LedgerNotice) => {
    if (isLedgerNotice(message)) {
      deliverNotice(message, listeners, () => {
        void rebuildParser()
      })
      return
    }
    const waiter = waiters.get(message.id)
    waiters.delete(message.id)
    if (waiter === undefined) {
      return
    }
    if (message.ok) {
      waiter.resolve(message.value)
      return
    }
    waiter.reject(new Error(message.error))
  })
  ledger.on('error', (error) => {
    failAll(error instanceof Error ? error : new Error('账本线程没有完成'))
  })
  parser.on('error', (error) => {
    console.error(error)
  })

  function failAll(error: Error): void {
    failed = error
    for (const waiter of waiters.values()) {
      waiter.reject(error)
    }
    waiters.clear()
  }

  function call(message: WithoutId<LedgerRequest>): Promise<unknown> {
    if (failed !== null) {
      return Promise.reject(failed)
    }
    const id = nextId
    nextId += 1
    const request: LedgerRequest = { ...message, id }
    return new Promise((resolve, reject) => {
      waiters.set(id, { resolve, reject })
      ledger.postMessage(request)
    })
  }

  function connectParsePort(): void {
    const channel = new MessageChannel()
    ledger.postMessage({ type: 'parse-port', port: channel.port1 }, [channel.port1])
    parser.postMessage({ type: 'parse-port', port: channel.port2 }, [channel.port2])
  }

  connectParsePort()

  async function rebuildParser(): Promise<void> {
    if (rebuildingParser) {
      return
    }
    rebuildingParser = true
    try {
      await terminate(parser)
      parser = spawnParser(directory)
      connectParsePort()
    } finally {
      rebuildingParser = false
    }
  }

  return {
    open(userData) {
      return call({ type: 'open', userData }).then(() => undefined)
    },
    async query(query, excludedDirectories) {
      return asReport(await call({ type: 'query', query, excludedDirectories }))
    },
    async sessions(request, excludedDirectories) {
      const value = await call({ type: 'sessions', request, excludedDirectories })
      if (!Array.isArray(value)) {
        throw new Error('会话明细没有读出')
      }
      return value as readonly ReportSessionNode[]
    },
    async unassigned(request, excludedDirectories) {
      const value = await call({ type: 'unassigned', request, excludedDirectories })
      if (!Array.isArray(value)) {
        throw new Error('待归属明细没有读出')
      }
      return value as readonly UnassignedItem[]
    },
    async exportBytes(query, excludedDirectories, exportedAt) {
      const value = await call({ type: 'export', query, excludedDirectories, exportedAt })
      if (!(value instanceof Uint8Array)) {
        throw new Error('导出没有完成')
      }
      return value
    },
    assign(request) {
      return call({ type: 'assign', request }).then(() => undefined)
    },
    suppress(request) {
      return call({ type: 'suppress', request }).then(() => undefined)
    },
    async createGroup(name) {
      const value = await call({ type: 'group-create', name })
      if (typeof value !== 'string' || value.length === 0) {
        throw new Error('分组没有创建')
      }
      return value
    },
    deleteGroup(groupId) {
      return call({ type: 'group-delete', groupId }).then(() => undefined)
    },
    applyGroupLayout(patch) {
      return call({ type: 'group-layout', patch }).then(() => undefined)
    },
    setIntervalMs(intervalMs) {
      return call({ type: 'interval', intervalMs }).then(() => undefined)
    },
    setCollectionActive(active) {
      return call({ type: 'collection-active', active }).then(() => undefined)
    },
    setUiVisible(visible) {
      return call({ type: 'ui-visible', visible }).then(() => undefined)
    },
    async summary() {
      return readTraySummary(await call({ type: 'summary' }))
    },
    async sourceStatuses(excludedDirectories) {
      const value = await call({ type: 'sources', excludedDirectories })
      if (!isToolSourceStatusList(value)) {
        throw new Error('数据来源状态没有读出')
      }
      return value
    },
    start() {
      return call({ type: 'start' }).then(() => undefined)
    },
    refreshNow() {
      return call({ type: 'refresh' }).then(() => undefined)
    },
    settle() {
      return call({ type: 'settle' }).then(() => undefined)
    },
    stop() {
      return call({ type: 'stop' }).then(() => undefined)
    },
    rebuildParser,
    async close() {
      await call({ type: 'stop' }).catch(() => undefined)
      await terminate(parser)
      await terminate(ledger)
    },
  }
}

function spawnParser(directory: string): Worker {
  return new Worker(path.join(directory, 'parse-worker.js'))
}

function deliverNotice(
  message: LedgerNotice,
  listeners: {
    onStatus: (status: LedgerStatus) => void
    onUpdated: () => void
  },
  onRoundIdle: () => void,
): void {
  if (message.type === 'status') {
    listeners.onStatus(message.status)
    return
  }
  if (message.type === 'round-idle') {
    onRoundIdle()
    return
  }
  listeners.onUpdated()
}

function asReport(value: unknown): UsageReport {
  if (typeof value !== 'object' || value === null || !('timeZone' in value) || !('projectsInScope' in value)) {
    throw new Error('账本查询没有完成')
  }
  return value as UsageReport
}

async function terminate(worker: Worker): Promise<void> {
  try {
    await worker.terminate()
  } catch {
    // 线程已经退出时，退出流程继续。
  }
}