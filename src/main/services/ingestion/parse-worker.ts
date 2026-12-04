import { parentPort } from 'node:worker_threads'
import { productionAdapters } from './production-registry'

type ParseRequest = {
  id: number
  toolId: string
  filePath: string
}

parentPort?.on('message', (message: ParseRequest) => {
  void parse(message)
})

async function parse(message: ParseRequest): Promise<void> {
  const adapter = productionAdapters.find((item) => item.descriptor.toolId === message.toolId)
  if (adapter?.parseSessionFile === undefined) {
    parentPort?.postMessage({ id: message.id, ok: false })
    return
  }
  try {
    const value = await adapter.parseSessionFile(message.filePath)
    parentPort?.postMessage({ id: message.id, ok: true, value })
  } catch {
    parentPort?.postMessage({ id: message.id, ok: false })
  }
}
