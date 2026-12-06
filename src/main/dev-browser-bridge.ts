import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { devBrowserBridgeDefaultPort, devBrowserBridgePaths } from '../shared/contracts/dev-browser'

export type DevBrowserChannelHandler = (payload: unknown) => unknown | Promise<unknown>

export type DevBrowserBridge = {
  start(): Promise<number>
  stop(): Promise<void>
  broadcast(event: string, data?: unknown): void
}

const devOrigin = 'http://127.0.0.1:5173'

function writeCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', devOrigin)
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.length === 0) {
    return null
  }
  return JSON.parse(text) as unknown
}

export function createDevBrowserBridge(handlers: Readonly<Record<string, DevBrowserChannelHandler>>): DevBrowserBridge {
  let server: Server | null = null
  const sseClients = new Set<ServerResponse>()

  function broadcast(event: string, data?: unknown): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data ?? null)}\n\n`
    for (const client of sseClients) {
      client.write(frame)
    }
  }

  return {
    broadcast,
    async start(): Promise<number> {
      const port = Number.parseInt(process.env.TOKEN_USAGE_DEV_BROWSER_PORT ?? String(devBrowserBridgeDefaultPort), 10)
      if (!Number.isFinite(port) || port <= 0 || port > 65535) {
        throw new Error('浏览器调试桥端口无效')
      }

      server = createServer(async (req, res) => {
        writeCors(res)
        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          res.end()
          return
        }

        const url = req.url?.split('?')[0] ?? ''
        if (req.method === 'GET' && url === devBrowserBridgePaths.health) {
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('ok')
          return
        }

        if (req.method === 'GET' && url === devBrowserBridgePaths.events) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          })
          sseClients.add(res)
          req.on('close', () => {
            sseClients.delete(res)
          })
          res.write(': connected\n\n')
          return
        }

        if (req.method === 'POST' && url === devBrowserBridgePaths.invoke) {
          let body: unknown
          try {
            body = await readJsonBody(req)
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, message: '请求体无效' }))
            return
          }

          const channel =
            typeof body === 'object' && body !== null && 'channel' in body && typeof (body as { channel: unknown }).channel === 'string'
              ? (body as { channel: string }).channel
              : null
          const payload = typeof body === 'object' && body !== null && 'payload' in body ? (body as { payload: unknown }).payload : undefined

          if (channel === null || channel.length === 0) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, message: '缺少 channel' }))
            return
          }

          const handler = handlers[channel]
          if (handler === undefined) {
            res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, message: `未知 channel: ${channel}` }))
            return
          }

          try {
            const result = await handler(payload)
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: true, result }))
          } catch (error) {
            const message = error instanceof Error ? error.message : '调用失败'
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, message }))
          }
          return
        }

        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('not found')
      })

      await new Promise<void>((resolve, reject) => {
        server!.once('error', reject)
        server!.listen(port, '127.0.0.1', () => {
          resolve()
        })
      })

      console.log(`[dev:browser] API 桥已就绪: http://127.0.0.1:${port}${devBrowserBridgePaths.invoke}`)
      return port
    },
    async stop(): Promise<void> {
      for (const client of sseClients) {
        client.end()
      }
      sseClients.clear()
      if (server === null) {
        return
      }
      const closing = server
      server = null
      await new Promise<void>((resolve, reject) => {
        closing.close((error) => {
          if (error !== undefined && error !== null) {
            reject(error)
            return
          }
          resolve()
        })
      })
    },
  }
}