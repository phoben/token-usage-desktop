import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import './claude-refresh-check-env'
import { claudeRefreshHome } from './claude-refresh-check-env'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerWindowIpc } from './ipc/window'
import { registerStandInSettings } from './ipc/settings-stand-in'
import { writeScanMode } from './scan-mode'
import { liveScanIntervalMs, startIngestion } from './services/ingestion/ingest'
import { productionAdapters } from './services/ingestion/production-registry'
import { createSqliteEventStore } from './services/usage/sqlite-store'

const sampleCount = 20
const visibilityThresholdMs = 60_000

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function claudeLine(timestamp: string, messageId: string): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp,
    message: {
      id: messageId,
      model: 'claude-sonnet-4-5',
      usage: {
        input_tokens: 0,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
        output_tokens: 1,
      },
    },
  })
}

async function readTodayTotal(window: BrowserWindow): Promise<number | null> {
  const value: unknown = await window.webContents.executeJavaScript(`(() => {
    const cell = document.querySelectorAll('[aria-label="五项用量指标"] > div')[4]
    const match = cell instanceof HTMLElement ? cell.innerText.match(/\\d+/) : null
    return match === null ? null : Number(match[0])
  })()`)
  return typeof value === 'number' ? value : null
}

async function waitForTotal(window: BrowserWindow, expected: number): Promise<number> {
  const started = performance.now()
  while (performance.now() - started < visibilityThresholdMs) {
    if ((await readTodayTotal(window)) === expected) {
      return performance.now() - started
    }
    await delay(200)
  }
  return performance.now() - started
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

void app.whenReady().then(async () => {
  const ledger = openLedgerDatabase()
  let exitCode = 1
  writeScanMode(app.getPath('userData'), 'live')
  const running = startIngestion(productionAdapters, createSqliteEventStore(ledger, 'Asia/Shanghai'), { intervalMs: liveScanIntervalMs })
  try {
    registerStandInSettings([])
    registerWindowIpc()
    registerReportIpc({
      database() {
        return ledger
      },
      tools() {
        return productionAdapters.map((adapter) => adapter.descriptor)
      },
    })
    const window = new BrowserWindow({
      show: true,
      width: 1480,
      height: 860,
      webPreferences: {
        preload: path.resolve('out/preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    await window.loadFile(path.resolve('out/renderer/index.html'))
    window.show()
    window.focus()
    await waitForText(window, '已连接本地账本')
    const latencies: number[] = []
    const failures: number[] = []
    for (let index = 0; index < sampleCount; index += 1) {
      const started = performance.now()
      writeFileSync(
        path.join(claudeRefreshHome, 'projects', `today-${index}.jsonl`),
        claudeLine(new Date().toISOString(), `today-c-${index}`),
        'utf8',
      )
      const elapsed = await waitForTotal(window, index + 1)
      const visible = (await readTodayTotal(window)) === index + 1
      latencies.push(visible ? elapsed : performance.now() - started)
      if (!visible || elapsed >= visibilityThresholdMs) {
        failures.push(index)
      }
    }
    const ratio = (sampleCount - failures.length) / sampleCount
    const maxMs = latencies.length === 0 ? 0 : Math.max(...latencies)
    console.log(
      `refresh-window-claude visible=${sampleCount - failures.length}/${sampleCount} ratio=${ratio.toFixed(2)} mode=live interval=${liveScanIntervalMs} threshold=${visibilityThresholdMs} fail=${failures.length} maxMs=${Math.round(maxMs)}`,
    )
    assert(ratio >= 0.95, `Claude 当日可见比例低于 95%：${ratio}`)
    assert(liveScanIntervalMs === 10_000, '实时复扫间隔不是 10 秒')
    exitCode = 0
  } catch (error) {
    console.error(error)
    exitCode = 1
  } finally {
    running.stop()
    ledger.close()
    app.exit(exitCode)
  }
})

async function waitForText(window: BrowserWindow, text: string): Promise<void> {
  const started = performance.now()
  while (performance.now() - started < visibilityThresholdMs) {
    const body = await window.webContents.executeJavaScript('document.body.innerText')
    if (typeof body === 'string' && body.includes(text)) {
      return
    }
    await delay(200)
  }
  throw new Error(`当日视图没有出现${text}`)
}
