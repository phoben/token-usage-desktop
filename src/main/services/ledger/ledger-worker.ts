import { parentPort, type MessagePort } from 'node:worker_threads'
import { openLedgerFile } from '../../db/connection'
import { resolveDatabasePath } from '../../db/database-path'
import { copyKnownDirectoryLabels } from '../usage/assignment-store'
import { backfillStatDays } from '../usage/stat-day-backfill'
import { readWindowsTimeZone } from '../usage/windows-time-zone'
import type { ParsedSessionFile } from '../ingestion/types'
import { startLedgerRuntime, type LedgerRuntime } from './ledger-runtime'
import { createLedgerStatusTracker, type LedgerStatusTracker } from './ledger-status-tracker'
import type { LedgerNotice, LedgerPortMessage, LedgerRequest, LedgerResponse } from './protocol'

const parent = parentPort
if (parent === null) {
  throw new Error('账本线程没有父端口')
}

type ParseWaiter = {
  resolve: (value: ParsedSessionFile) => void
  reject: (error: Error) => void
}

let runtime: LedgerRuntime | null = null
let statusTracker: LedgerStatusTracker | null = null
let parseFile: (toolId: string, filePath: string) => Promise<ParsedSessionFile> = () => Promise.reject(new Error('解析线程还没有接上'))
const pendingParses = new Map<number, ParseWaiter>()
let nextParseId = 0
const parseTimeoutMs = 5 * 60 * 1000

parent.on('message', (message: LedgerRequest | LedgerPortMessage) => {
  if (message.type === 'parse-port') {
    bindParsePort(message.port)
    return
  }
  void handle(message)
})

function bindParsePort(port: MessagePort): void {
  port.on('message', (message: { id?: number; ok?: boolean; value?: ParsedSessionFile }) => {
    if (typeof message.id !== 'number') {
      return
    }
    const waiter = pendingParses.get(message.id)
    pendingParses.delete(message.id)
    if (waiter === undefined) {
      return
    }
    if (message.ok === true && message.value !== undefined) {
      waiter.resolve(message.value)
      return
    }
    waiter.reject(new Error('解析没有完成'))
  })
  parseFile = (toolId, filePath) => {
    const id = nextParseId
    nextParseId += 1
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!pendingParses.delete(id)) {
          return
        }
        reject(new Error('解析超时'))
      }, parseTimeoutMs)
      pendingParses.set(id, {
        resolve(value) {
          clearTimeout(timer)
          resolve(value)
        },
        reject(error) {
          clearTimeout(timer)
          reject(error)
        },
      })
      port.postMessage({ id, toolId, filePath })
    })
  }
}

async function handle(message: LedgerRequest): Promise<void> {
  try {
    if (message.type === 'open') {
      const database = openLedgerFile(resolveDatabasePath({ userData: message.userData }))
      copyKnownDirectoryLabels(database)
      backfillStatDays(database, readWindowsTimeZone())
      statusTracker = createLedgerStatusTracker((status) => {
        const notice: LedgerNotice = { type: 'status', status }
        parent?.postMessage(notice)
      })
      runtime = startLedgerRuntime({
        userData: message.userData,
        database,
        parseFile: (toolId, filePath) => parseFile(toolId, filePath),
        notifyActivity(activity) {
          statusTracker?.setActivity(activity)
        },
        notifyBackfill(progress) {
          statusTracker?.setBackfill(progress)
        },
        notifyUpdated() {
          const notice: LedgerNotice = { type: 'updated' }
          parent?.postMessage(notice)
        },
        notifyRoundIdle() {
          const notice: LedgerNotice = { type: 'round-idle' }
          parent?.postMessage(notice)
        },
      })
      reply(message.id, true)
      return
    }
    const current = runtime
    if (current === null) {
      throw new Error('本地账本尚未打开')
    }
    const value = await dispatchWithStatus(current, message)
    reply(message.id, true, value)
  } catch (error) {
    reply(message.id, false, errorText(error))
  }
}

function readsLedger(message: LedgerRequest): boolean {
  return (
    message.type === 'query' ||
    message.type === 'sessions' ||
    message.type === 'unassigned' ||
    message.type === 'export' ||
    message.type === 'summary' ||
    message.type === 'sources'
  )
}

async function dispatchWithStatus(current: LedgerRuntime, message: LedgerRequest): Promise<unknown> {
  if (readsLedger(message)) {
    statusTracker?.beginReading()
    try {
      return await dispatch(current, message)
    } finally {
      statusTracker?.endReading()
    }
  }
  return dispatch(current, message)
}

async function dispatch(current: LedgerRuntime, message: LedgerRequest): Promise<unknown> {
  if (message.type === 'query') {
    return current.query(message.query, message.excludedDirectories)
  }
  if (message.type === 'sessions') {
    return current.sessions(message.request, message.excludedDirectories)
  }
  if (message.type === 'unassigned') {
    return current.unassigned(message.request.query, message.request.includeHidden, message.excludedDirectories)
  }
  if (message.type === 'export') {
    return current.exportBytes(message.query, message.excludedDirectories, message.exportedAt)
  }
  if (message.type === 'assign') {
    current.assign(message.request)
    return undefined
  }
  if (message.type === 'suppress') {
    current.suppress(message.request)
    return undefined
  }
  if (message.type === 'group-create') {
    return current.createGroup(message.name)
  }
  if (message.type === 'group-delete') {
    current.deleteGroup(message.groupId)
    return undefined
  }
  if (message.type === 'group-layout') {
    current.applyGroupLayout(message.patch)
    return undefined
  }
  if (message.type === 'interval') {
    current.setIntervalMs(message.intervalMs)
    return undefined
  }
  if (message.type === 'collection-active') {
    current.setCollectionActive(message.active)
    return undefined
  }
  if (message.type === 'ui-visible') {
    current.setUiVisible(message.visible)
    return undefined
  }
  if (message.type === 'summary') {
    return current.summary()
  }
  if (message.type === 'sources') {
    return current.sourceStatuses(message.excludedDirectories)
  }
  if (message.type === 'start') {
    current.start()
    return undefined
  }
  if (message.type === 'refresh') {
    current.refreshNow()
    return undefined
  }
  if (message.type === 'settle') {
    current.settle()
    return undefined
  }
  if (message.type === 'stop') {
    current.stop()
    return undefined
  }
  return undefined
}

function reply(id: number, ok: boolean, value?: unknown): void {
  const response: LedgerResponse = ok ? { id, ok: true, ...(value === undefined ? {} : { value }) } : { id, ok: false, error: typeof value === 'string' ? value : '账本操作没有完成' }
  parent?.postMessage(response)
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message
  }
  return '账本操作没有完成'
}
