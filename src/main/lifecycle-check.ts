import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import './lifecycle-check-env'
import { lifecycleCodexHome } from './lifecycle-check-env'
import { applyStartupChoice, createAppLifecycle, readStartupEnabled, trayIcon } from './lifecycle'
import { emptyTraySummary, trayMenuLabels } from './tray-summary'
import { createCollectionGate } from './services/ingestion/collection-gate'
import { startIngestion } from './services/ingestion/ingest'
import { createCodexAdapter } from './services/ingestion/sources/codex/adapter'
import { createMemoryEventStore } from './services/usage/memory-store'

const sessions = path.join(lifecycleCodexHome, 'sessions')

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function usageLine(responseId: string): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

void app.whenReady().then(async () => {
  let exitCode = 1
  const store = createMemoryEventStore()
  const gate = createCollectionGate()
  const running = startIngestion([createCodexAdapter(lifecycleCodexHome)], store, {
    intervalMs: 200,
    collectionGate: gate,
  })
  let quitAttempts = 0
  app.on('before-quit', (event) => {
    quitAttempts += 1
    event.preventDefault()
  })
  try {
    assert(readStartupEnabled(app.getPath('userData')) === false, '开机启动默认不是关闭')
    const startupCalls: boolean[] = []
    let startupFile = 'missing'
    applyStartupChoice(true, {
      write(enabled) {
        startupFile = enabled ? '1' : '0'
      },
      register(enabled) {
        startupCalls.push(enabled)
      },
    })
    applyStartupChoice(false, {
      write(enabled) {
        startupFile = enabled ? '1' : '0'
      },
      register(enabled) {
        startupCalls.push(enabled)
      },
    })
    assert(startupCalls.join(',') === 'true,false', `开机启动替身调用不是开然后关：${startupCalls.join(',')}`)
    assert(startupFile === '0', '关闭开机启动后标志不是关')
    const window = new BrowserWindow({ show: true, width: 480, height: 320 })
    let latestWindow = window
    const lifecycle = createAppLifecycle({
      icon: trayIcon(undefined),
      startupEnabled: false,
      registerStartup() {
        throw new Error('默认关闭时不应该登记开机启动')
      },
      stopCollection() {
        running.stop()
      },
      openWindow() {
        latestWindow = new BrowserWindow({ show: true, width: 480, height: 320 })
        lifecycle.bind(latestWindow)
        return latestWindow
      },
      readScanMode: () => 'standard',
      setScanMode() {
        return undefined
      },
    })
    lifecycle.bind(window)
    const expectedMenu = trayMenuLabels(emptyTraySummary).join(',')
    assert(lifecycle.labels().join(',') === expectedMenu, `托盘菜单不是${expectedMenu}：${lifecycle.labels().join(',')}`)
    const beforeClose = store.events().length
    gate.pause()
    running.syncCollection()
    window.close()
    assert(window.isDestroyed() === true, '关窗没有销毁窗口')
    writeFileSync(path.join(sessions, 'while-hidden.jsonl'), usageLine('while-hidden'), 'utf8')
    const appeared = await waitForCount(store, beforeClose + 1)
    assert(appeared === false, '关窗后仍在采集')
    lifecycle.open()
    assert(BrowserWindow.getAllWindows().some((item) => !item.isDestroyed() && item.isVisible()), '托盘打开没有回到窗口')
    lifecycle.quit()
    assert(quitAttempts === 1, '退出没有请求结束进程')
    writeFileSync(path.join(sessions, 'after-quit.jsonl'), usageLine('after-quit'), 'utf8')
    await delay(500)
    assert(store.events().length === beforeClose, '完全退出后仍在采集')
    console.log('lifecycle check ok')
    exitCode = 0
  } catch (error) {
    console.error(error)
    exitCode = 1
  } finally {
    running.stop()
    app.exit(exitCode)
  }
})

async function waitForCount(store: { events(): readonly unknown[] }, expected: number): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < 5_000) {
    if (store.events().length === expected) {
      return true
    }
    await delay(50)
  }
  return false
}