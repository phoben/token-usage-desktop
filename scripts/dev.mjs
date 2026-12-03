import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { build, createServer } from 'vite'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const root = process.cwd()

const rendererServer = await createServer({
  configFile: path.join(root, 'vite.renderer.config.ts'),
})
await rendererServer.listen()

const devServerUrl = rendererServer.resolvedUrls?.local?.[0]
if (devServerUrl === undefined) {
  throw new Error('Vite did not report a local URL')
}

await build({
  configFile: path.join(root, 'vite.preload.config.ts'),
})

const mainWatcher = await build({
  configFile: path.join(root, 'vite.main.config.ts'),
  build: { watch: {} },
})

let electronProcess = null
let quitting = false
let restarting = false

function startElectron() {
  const previous = electronProcess
  if (previous !== null) {
    restarting = true
    previous.kill()
  }

  const child = spawn(String(electronPath), ['.'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: devServerUrl },
  })
  electronProcess = child
  child.on('exit', (code) => {
    if (restarting && electronProcess !== child) {
      restarting = false
      return
    }
    if (quitting) {
      return
    }
    quitting = true
    void shutdown(code ?? 0)
  })
}

async function shutdown(code) {
  electronProcess?.kill()
  await rendererServer.close()
  await mainWatcher.close()
  process.exit(code)
}

let started = false
mainWatcher.on('event', (event) => {
  if (event.code === 'ERROR') {
    console.error(event.error)
    return
  }
  if (event.code !== 'END') {
    return
  }
  if (!started) {
    started = true
  }
  startElectron()
})

process.on('SIGINT', () => {
  quitting = true
  void shutdown(0)
})
process.on('SIGTERM', () => {
  quitting = true
  void shutdown(0)
})
