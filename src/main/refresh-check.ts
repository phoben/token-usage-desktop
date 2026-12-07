import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import './refresh-check-env'
import { refreshCodexHome, representativeFileCount } from './refresh-check-env'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerWindowIpc } from './ipc/window'
import { registerStandInSettings } from './ipc/settings-stand-in'
import { writeScanMode } from './scan-mode'
import { liveScanIntervalMs, startIngestion } from './services/ingestion/ingest'
import { productionAdapters } from './services/ingestion/production-registry'
import { statDay } from './services/usage/aggregate'
import { createSqliteEventStore, readStoredEvents } from './services/usage/sqlite-store'

const sampleCount = 20
const visibilityThresholdMs = 60_000
const timeZone = 'Asia/Shanghai'
const sessions = path.join(refreshCodexHome, 'sessions')

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function usageLine(timestamp: string, responseId: string): string {
  return JSON.stringify({
    timestamp,
    type: 'token_usage_record',
    payload: {
      response_id: responseId,
      usage: {
        input_tokens: 0,
        cached_input_tokens: 0,
        cache_write_input_tokens: 0,
        output_tokens: 1,
        reasoning_output_tokens: 0,
        total_tokens: 1,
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

async function waitForTotal(window: BrowserWindow, expected: number | null): Promise<number> {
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
  const historyStamp = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
  for (let index = 0; index < representativeFileCount; index += 1) {
    writeFileSync(path.join(sessions, `history-${index}.jsonl`), usageLine(historyStamp, `history-${index}`), 'utf8')
  }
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
    const today = statDay(new Date().toISOString(), timeZone)
    const historyReady = await waitForCount(ledger, representativeFileCount)
    assert(historyReady, `首次历史回填没有在 ${visibilityThresholdMs} ms 内完成`)
    await delay(liveScanIntervalMs + 500)
    const stored = readStoredEvents(ledger)
    const historyCount = stored.filter((event) => statDay(event.occurredAt, timeZone) !== today).length
    const todayBefore = stored.filter((event) => statDay(event.occurredAt, timeZone) === today).length
    assert(historyCount === representativeFileCount, `历史条数不是 ${representativeFileCount}`)
    assert(todayBefore === 0, '历史回填进入了当日账')
    const todayTotal = await readTodayTotal(window)
    assert(todayTotal === null, `当日视图把首次历史回填算进了今天：${String(todayTotal)}`)

    const latencies: number[] = []
    const failures: number[] = []
    for (let index = 0; index < sampleCount; index += 1) {
      const started = performance.now()
      writeFileSync(path.join(sessions, `today-${index}.jsonl`), usageLine(new Date().toISOString(), `today-${index}`), 'utf8')
      const elapsed = await waitForTotal(window, index + 1)
      const visible = (await readTodayTotal(window)) === index + 1
      latencies.push(visible ? elapsed : performance.now() - started)
      if (!visible || elapsed >= visibilityThresholdMs) {
        failures.push(index)
      }
    }
    await delay(liveScanIntervalMs + 500)
    const after = readStoredEvents(ledger)
    const historyAfter = after.filter((event) => statDay(event.occurredAt, timeZone) !== today).length
    const todayAfter = after.filter((event) => statDay(event.occurredAt, timeZone) === today).length
    assert(historyAfter === representativeFileCount, '复扫改变了历史条数')
    assert(todayAfter === sampleCount, '复扫改变了当日条数')
    const ratio = (sampleCount - failures.length) / sampleCount
    const version = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8')) as { version?: string }
    const maxMs = latencies.length === 0 ? 0 : Math.max(...latencies)
    console.log(
      `refresh-window visible=${sampleCount - failures.length}/${sampleCount} ratio=${ratio.toFixed(2)} mode=live interval=${liveScanIntervalMs} historyFiles=${representativeFileCount} threshold=${visibilityThresholdMs} fail=${failures.length} maxMs=${Math.round(maxMs)} app=${version.version ?? 'unknown'} electron=${process.versions.electron}`,
    )
    assert(ratio >= 0.95, `当日可见比例低于 95%：${ratio}`)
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

async function waitForCount(ledger: { prepare(sql: string): { get(): unknown } }, expected: number): Promise<boolean> {
  const started = performance.now()
  while (performance.now() - started < visibilityThresholdMs) {
    const row = ledger.prepare('SELECT COUNT(*) AS count FROM usage_events').get()
    if (typeof row === 'object' && row !== null && 'count' in row && row.count === expected) {
      return true
    }
    await delay(200)
  }
  return false
}
