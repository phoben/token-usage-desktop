import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import type { ParsedSessionFile } from './types'

type Pending = {
  resolve: (value: ParsedSessionFile) => void
  reject: (error: Error) => void
}

export function createWorkerParser(): { parse(toolId: string, filePath: string): Promise<ParsedSessionFile>; stop(): void } {
  const worker = new Worker(path.join(path.dirname(fileURLToPath(import.meta.url)), 'parse-worker.js'))
  const pending = new Map<number, Pending>()
  let nextId = 0
  worker.on('message', (message: { id?: number; ok?: boolean; value?: ParsedSessionFile }) => {
    if (typeof message.id !== 'number') {
      return
    }
    const waiter = pending.get(message.id)
    pending.delete(message.id)
    if (waiter === undefined) {
      return
    }
    if (message.ok === true && message.value !== undefined) {
      waiter.resolve(message.value)
      return
    }
    waiter.reject(new Error('解析没有完成'))
  })
  worker.on('error', () => {
    for (const waiter of pending.values()) {
      waiter.reject(new Error('解析没有完成'))
    }
    pending.clear()
  })
  return {
    parse(toolId, filePath) {
      const id = nextId
      nextId += 1
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        worker.postMessage({ id, toolId, filePath })
      })
    },
    stop() {
      void worker.terminate()
    },
  }
}
