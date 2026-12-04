import { parentPort, type MessagePort } from 'node:worker_threads'
import { productionAdapters } from './production-registry'

type ParseRequest = {
  id: number
  toolId: string
  filePath: string
}

type ParsePortMessage = {
  type: 'parse-port'
  port: MessagePort
}

type ReplyPort = {
  postMessage(message: unknown): void
}

parentPort?.on('message', (message: ParseRequest | ParsePortMessage) => {
  if (isParsePort(message)) {
    bind(message.port)
    return
  }
  void respond(parentPort, message)
})

function bind(port: MessagePort): void {
  port.on('message', (message: ParseRequest) => {
    void respond(port, message)
  })
}

async function respond(port: ReplyPort | null, message: ParseRequest): Promise<void> {
  const adapter = productionAdapters.find((item) => item.descriptor.toolId === message.toolId)
  if (adapter?.parseSessionFile === undefined) {
    port?.postMessage({ id: message.id, ok: false })
    return
  }
  try {
    const value = await adapter.parseSessionFile(message.filePath)
    port?.postMessage({ id: message.id, ok: true, value })
  } catch {
    port?.postMessage({ id: message.id, ok: false })
  }
}

function isParsePort(message: ParseRequest | ParsePortMessage): message is ParsePortMessage {
  return 'type' in message && message.type === 'parse-port'
}
