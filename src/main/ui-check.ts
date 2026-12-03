import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import './ui-check-env'
import './env-setup'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerWindowIpc } from './ipc/window'
import { productionAdapters } from './services/ingestion/production-registry'
import { applyEvents } from './services/usage/apply'
import { claudeFinal, codexEvent } from './services/usage/examples'
import { createSqliteEventStore } from './services/usage/sqlite-store'

type PageSnapshot = {
  status: string
  footer: string
  reminder: string
  expandLabels: string[]
  projectNames: string[]
  body: string
}

const occurredAt = new Date().toISOString()

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

async function readPage(window: BrowserWindow): Promise<PageSnapshot> {
  return window.webContents.executeJavaScript(`(() => {
    const text = document.body.innerText
    const footer = [...document.querySelectorAll('tfoot tr, .ant-table-summary tr')].map((row) => row.innerText).join('\\n')
    const status = document.querySelector('footer')?.innerText ?? ''
    const reminder = [...document.querySelectorAll('button')].map((button) => button.innerText).find((label) => label.includes('待归属')) ?? ''
    const expandLabels = [...document.querySelectorAll('[data-expand-key]')].map((node) => node.getAttribute('aria-label') ?? '')
    const projectNames = [...document.querySelectorAll('[data-project-id]')].map((node) => node.innerText)
    return { status, footer, reminder, expandLabels, projectNames, body: text }
  })()`)
}

async function choose(window: BrowserWindow, label: string, optionText: string): Promise<void> {
  const picked = await window.webContents.executeJavaScript(`(async () => {
    const roots = [...document.querySelectorAll('.ant-select')]
    const root = roots[${label === 'tool' ? 0 : 1}]
    if (!(root instanceof HTMLElement)) {
      return 'missing-select'
    }
    root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 200))
    const option = [...document.querySelectorAll('[role="option"], .ant-select-item-option')].find((node) => node.textContent?.trim() === '${optionText}')
    if (!(option instanceof HTMLElement)) {
      return 'missing-option'
    }
    option.click()
    await new Promise((resolve) => setTimeout(resolve, 250))
    return 'ok'
  })()`)
  if (picked !== 'ok') {
    const hints = await window.webContents.executeJavaScript(`(() => {
      const labels = [...document.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label'))
      const selects = [...document.querySelectorAll('.ant-select')].map((node) => node.innerText)
      return { labels, selects }
    })()`)
    throw new Error(`未能选择${label}中的${optionText}：${String(picked)} ${JSON.stringify(hints)}`)
  }
}

async function waitFor(window: BrowserWindow, includes: string): Promise<PageSnapshot> {
  const deadline = Date.now() + 8000
  let latest: PageSnapshot | null = null
  while (Date.now() < deadline) {
    latest = await readPage(window)
    if (latest.body.includes(includes)) {
      return latest
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`页面没有出现「${includes}」：${latest?.body ?? ''}`)
}

void app.whenReady().then(async () => {
  const ledger = openLedgerDatabase()
  let exitCode = 1
  try {
    applyEvents(createSqliteEventStore(ledger), [
      { ...codexEvent, occurredAt },
      { ...claudeFinal, occurredAt },
    ])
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
      show: false,
      width: 1280,
      height: 800,
      webPreferences: {
        preload: path.resolve('out/preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    await window.loadFile(path.resolve('out/renderer/index.html'))
    const all = await waitFor(window, '当前范围总计（含待归属）')
    assert(all.body.includes('219'), `全部总计不是 219：${all.footer}`)
    assert(all.reminder.includes('2'), `待归属条数不是 2：${all.reminder}`)
    assert(!all.projectNames.some((name) => name.includes('待归属')), `项目表出现了待归属：${all.projectNames.join(',')}`)
    assert(all.expandLabels.length === 0, `没有项目行时不该有展开按钮：${all.expandLabels.join(',')}`)
    assert(all.status.includes('已连接本地账本'), `状态不是已连接：${all.status}`)

    await choose(window, 'tool', 'codex')
    const filtered = await waitFor(window, '110')
    assert(filtered.footer.includes('110'), `筛选 Codex 后总计不是 110：${filtered.footer}`)
    assert(!filtered.footer.includes('219'), `筛选后的页脚仍是全部总计：${filtered.footer}`)
    assert(filtered.reminder.includes('1'), `筛选后待归属条数不是 1：${filtered.reminder}`)
    assert(filtered.expandLabels.length === 0, '筛选没有新增可展开的项目行')

    await choose(window, 'tool', '全部工具')
    const restored = await waitFor(window, '219')
    assert(restored.footer.includes('219'), `恢复全部工具后总计不是 219：${restored.footer}`)
    assert(restored.expandLabels.length === 0, '恢复后出现了展开按钮')
    console.log('ui check ok')
    exitCode = 0
  } catch (error) {
    console.error(error)
    exitCode = 1
  } finally {
    ledger.close()
    app.exit(exitCode)
  }
})
