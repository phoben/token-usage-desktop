import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { build, createServer } from 'vite'
const devBrowserBridgeDefaultPort = 5174
const devBrowserBridgeHealthPath = '/health'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const root = process.cwd()
const browserMode = process.argv.includes('--browser')

if (browserMode) {
  process.env.TOKEN_USAGE_DEV_BROWSER = '1'
}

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
let orcaOpened = false

function startElectron() {
  const previous = electronProcess
  if (previous !== null) {
    restarting = true
    previous.kill()
  }

  const child = spawn(String(electronPath), ['.'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devServerUrl,
      ...(browserMode ? { TOKEN_USAGE_DEV_BROWSER: '1' } : {}),
    },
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

  if (browserMode && !orcaOpened) {
    orcaOpened = true
    void openDevBrowserWhenReady(devServerUrl)
  }
}

async function waitForBridge() {
  const port = process.env.TOKEN_USAGE_DEV_BROWSER_PORT ?? String(devBrowserBridgeDefaultPort)
  const healthUrl = `http://127.0.0.1:${port}${devBrowserBridgeHealthPath}`
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(healthUrl)
      if (response.ok) {
        return true
      }
    } catch {
      // 主进程尚未启动 HTTP 桥
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }
  return false
}

function openOrcaTab(url) {
  return new Promise((resolve) => {
    const child = spawn('orca', ['tab', 'create', '--url', url], {
      stdio: 'inherit',
      shell: true,
    })
    child.on('error', () => {
      resolve(false)
    })
    child.on('exit', (code) => {
      resolve(code === 0)
    })
  })
}

async function openDevBrowserWhenReady(url) {
  const bridgeReady = await waitForBridge()
  if (!bridgeReady) {
    console.log(`[dev:browser] HTTP 桥未就绪，请手动打开 ${url}`)
    console.log(`[dev:browser]   orca tab create --url ${url}`)
    return
  }

  const opened = await openOrcaTab(url)
  if (opened) {
    console.log(`[dev:browser] 已在 Orca 浏览器打开 ${url}`)
    return
  }

  console.log(`[dev:browser] 无法自动打开 Orca，请手动打开 ${url}`)
  console.log(`[dev:browser]   orca tab create --url ${url}`)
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
    if (browserMode) {
      console.log(`[dev:browser] Vite: ${devServerUrl}，主进程无窗口，API 经 HTTP 桥`)
    }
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