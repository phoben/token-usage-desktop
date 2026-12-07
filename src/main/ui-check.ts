import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import './ui-check-env'
import './env-setup'
import { openLedgerDatabase } from './db/open-database'
import { deriveLedgerStatus } from '../shared/contracts/ledger-status'
import { registerReportIpc } from './ipc/report'
import { registerScanStandIn } from './ipc/scan-stand-in'
import { registerStandInSettings } from './ipc/settings-stand-in'
import { registerWindowIpc } from './ipc/window'
import { productionAdapters } from './services/ingestion/production-registry'
import { applyEvents } from './services/usage/apply'
import { assignSelected, ensureProject, readMemory, replaceDirectories, writeWorkspace } from './services/usage/assignment-store'
import { claudeFinal, codexEvent } from './services/usage/examples'
import { createSqliteEventStore } from './services/usage/sqlite-store'

const sampleProjectId = 'sample-project'
const sampleProjectName = '样本项目'

type PageSnapshot = {
  status: string
  footer: string
  reminder: string
  expandLabels: string[]
  expandKeys: string[]
  projectNames: string[]
  body: string
}

type NarrowSnapshot = {
  separator: boolean
  sidebarWidth: number
  metricsOverflow: boolean
  controls: { name: string; ok: boolean }[]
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
    const expandNodes = [...document.querySelectorAll('[data-expand-key]')]
    const expandLabels = expandNodes.map((node) => node.getAttribute('aria-label') ?? '')
    const expandKeys = expandNodes.map((node) => node.getAttribute('data-expand-key') ?? '')
    const projectNames = [...document.querySelectorAll('[data-project-id]')].map((node) => node.innerText)
    return { status, footer, reminder, expandLabels, expandKeys, projectNames, body: text }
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

async function clickExpand(window: BrowserWindow, label: string): Promise<void> {
  const clicked = await window.webContents.executeJavaScript(`(() => {
    const button = [...document.querySelectorAll('[data-expand-key]')].find((node) => node.getAttribute('aria-label') === '${label}')
    if (!(button instanceof HTMLElement)) {
      return false
    }
    button.click()
    return true
  })()`)
  assert(clicked === true, `没有点到${label}`)
}

async function clickProject(window: BrowserWindow, projectId: string): Promise<void> {
  const clicked = await window.webContents.executeJavaScript(`(() => {
    const button = document.querySelector('[data-project-id="${projectId}"]')
    if (!(button instanceof HTMLElement)) {
      return false
    }
    button.click()
    return true
  })()`)
  assert(clicked === true, `没有点到项目 ${projectId}`)
}

async function waitForKey(window: BrowserWindow, key: string): Promise<PageSnapshot> {
  const deadline = Date.now() + 8000
  let latest: PageSnapshot | null = null
  while (Date.now() < deadline) {
    latest = await readPage(window)
    if (latest.expandKeys.includes(key)) {
      return latest
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`没有展开行 ${key}：${latest?.expandKeys.join(',') ?? ''}`)
}

async function waitForLabel(window: BrowserWindow, label: string): Promise<PageSnapshot> {
  const deadline = Date.now() + 8000
  let latest: PageSnapshot | null = null
  while (Date.now() < deadline) {
    latest = await readPage(window)
    if (latest.expandLabels.includes(label)) {
      return latest
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`没有展开按钮 ${label}：${latest?.expandLabels.join(',') ?? ''}`)
}

async function waitForNarrow(window: BrowserWindow): Promise<NarrowSnapshot> {
  const deadline = Date.now() + 8000
  let latest: NarrowSnapshot | null = null
  while (Date.now() < deadline) {
    latest = await window.webContents.executeJavaScript(`(() => {
      const hit = (name, node) => {
        if (!(node instanceof HTMLElement)) {
          return { name, ok: false }
        }
        node.scrollIntoView({ block: 'center', inline: 'nearest' })
        const rect = node.getBoundingClientRect()
        const x = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2))
        const y = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2))
        const target = document.elementFromPoint(x, y)
        const inside = target === node || (target instanceof Node && node.contains(target))
        const visible = rect.width > 8 && rect.height > 8 && rect.top >= -1 && rect.left >= -1 && rect.bottom <= window.innerHeight + 1 && rect.right <= window.innerWidth + 1
        return { name, ok: inside && visible }
      }
      const exportButton = document.querySelector('button[aria-label="导出当前范围"]')
      const aside = document.querySelector('aside')
      const metrics = [...document.querySelectorAll('[aria-label="五项用量指标"] > div')]
      return {
        separator: document.querySelector('[aria-label="调整侧边栏宽度"]') !== null,
        sidebarWidth: aside instanceof HTMLElement ? aside.getBoundingClientRect().width : -1,
        metricsOverflow: metrics.some((node) => node.scrollWidth > node.clientWidth + 1),
        controls: [
          hit('概览', document.querySelector('[data-project-id="all"]')),
          hit('样本项目', document.querySelector('[data-project-id="${sampleProjectId}"]')),
          hit('工具筛选', document.querySelector('[data-ledger-filter="tool"]')),
          hit('日期', document.querySelector('[aria-label="选择统计日期或范围"]')),
          hit('导出', exportButton),
          hit('展开', document.querySelector('[data-expand-key="project:${sampleProjectId}"]')),
          hit('待归属', document.querySelector('[aria-label="管理 1 个待归属工作区"]')),
        ],
      }
    })()`)
    if (latest !== null && latest.separator === false && latest.sidebarWidth <= 72 && latest.controls.every((item) => item.ok)) {
      return latest
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return latest ?? { separator: true, sidebarWidth: -1, metricsOverflow: true, controls: [] }
}

async function waitForSnapshot(
  window: BrowserWindow,
  ready: (page: PageSnapshot) => boolean,
  message: string,
): Promise<PageSnapshot> {
  const deadline = Date.now() + 8000
  let latest: PageSnapshot | null = null
  while (Date.now() < deadline) {
    latest = await readPage(window)
    if (ready(latest)) {
      return latest
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`${message}：${latest?.footer ?? ''}`)
}

async function clickNamed(window: BrowserWindow, selector: string): Promise<void> {
  const clicked = await window.webContents.executeJavaScript(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (!(node instanceof HTMLElement)) {
      return false
    }
    node.click()
    return true
  })()`)
  assert(clicked === true, `没有点到 ${selector}`)
}

async function clickDialogText(window: BrowserWindow, text: string): Promise<void> {
  const clicked = await window.webContents.executeJavaScript(`(() => {
    const node = [...document.querySelectorAll('.ant-modal label, .ant-modal button')].find((item) => item.textContent?.includes(${JSON.stringify(text)}))
    if (node instanceof HTMLElement) {
      const input = node.querySelector('input')
      if (input instanceof HTMLElement) {
        input.click()
      } else {
        node.click()
      }
      return true
    }
    const row = [...document.querySelectorAll('.ant-modal tr')].find((item) => item.textContent?.includes(${JSON.stringify(text)}))
    const input = row?.querySelector('input')
    if (input instanceof HTMLElement) {
      input.click()
      return true
    }
    return false
  })()`)
  assert(clicked === true, `弹窗里没有点到${text}`)
}

async function chooseTarget(window: BrowserWindow, optionText: string): Promise<void> {
  const picked = await window.webContents.executeJavaScript(`(async () => {
    const input = document.querySelector('[aria-label="目标项目"]')
    const root = input instanceof HTMLElement ? input.closest('.ant-select') : null
    if (!(root instanceof HTMLElement)) {
      return 'missing-select'
    }
    root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 200))
    const option = [...document.querySelectorAll('[role="option"], .ant-select-item-option')].find((node) => node.textContent?.trim() === ${JSON.stringify(optionText)})
    if (!(option instanceof HTMLElement)) {
      return 'missing-option'
    }
    option.click()
    await new Promise((resolve) => setTimeout(resolve, 200))
    return 'ok'
  })()`)
  assert(picked === 'ok', `没有选中目标项目：${String(picked)}`)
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
  let queries = 0
  try {
    applyEvents(createSqliteEventStore(ledger, 'Asia/Shanghai'), [
      { ...codexEvent, occurredAt },
      { ...claudeFinal, occurredAt },
    ])
    registerWindowIpc()
    const startupCalls: boolean[] = []
    registerStandInSettings(startupCalls)
    const scanStandIn = registerScanStandIn()
    registerReportIpc({
      database() {
        return ledger
      },
      tools() {
        return productionAdapters.map((adapter) => adapter.descriptor)
      },
      onQuery() {
        queries += 1
        scanStandIn.setStatus(deriveLedgerStatus({ activity: 'idle', backfill: null, reading: true }))
      },
      onQueryDone() {
        scanStandIn.setStatus(deriveLedgerStatus({ activity: 'idle', backfill: null, reading: false }))
      },
    })
    const window = new BrowserWindow({
      show: false,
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
    const startup = await window.webContents.executeJavaScript(`(async () => {
      const first = await window.api.settings.readStartup()
      const turnedOn = await window.api.settings.setStartup(true)
      const afterOn = await window.api.settings.readStartup()
      const turnedOff = await window.api.settings.setStartup(false)
      const afterOff = await window.api.settings.readStartup()
      return [first, turnedOn, afterOn, turnedOff, afterOff].join(',')
    })()`)
    assert(startup === 'false,true,true,false,false', `开机启动读取和切换不是默认关再开再关：${String(startup)}`)
    assert(startupCalls.join(',') === 'true,false', `开机启动替身不是开然后关：${startupCalls.join(',')}`)
    const all = await waitFor(window, '用量概览')
    assert(all.body.includes('219'), `概览总计不是 219：${all.body}`)
    assert(all.reminder.includes('2'), `待归属工作区数不是 2：${all.reminder}`)
    assert(!all.projectNames.some((name) => name.includes('待归属')), `项目表出现了待归属：${all.projectNames.join(',')}`)
    assert(all.expandLabels.length === 0, `没有项目行时不该有展开按钮：${all.expandLabels.join(',')}`)
    assert(all.status.includes('已是最新'), `状态不是已是最新：${all.status}`)

    await choose(window, 'tool', 'Codex')
    const filtered = await waitFor(window, '110')
    assert(filtered.body.includes('110'), `筛选 Codex 后总计不是 110：${filtered.body}`)
    assert(!filtered.body.includes('219'), `筛选后概览仍显示全部总计：${filtered.body}`)
    assert(filtered.reminder.includes('1'), `筛选后待归属工作区数不是 1：${filtered.reminder}`)
    assert(filtered.expandLabels.length === 0, '筛选没有新增可展开的项目行')

    await choose(window, 'tool', '全部工具')
    const restored = await waitFor(window, '219')
    assert(restored.body.includes('219'), `恢复全部工具后总计不是 219：${restored.body}`)
    assert(restored.expandLabels.length === 0, '恢复后出现了展开按钮')

    ensureProject(ledger, sampleProjectId, sampleProjectName)
    replaceDirectories(ledger, sampleProjectId, [
      { directoryKey: 'dir-main', label: '主目录' },
      { directoryKey: 'dir-wt-a', label: '工作区一' },
      { directoryKey: 'dir-wt-b', label: '工作区二' },
      { directoryKey: 'dir-clone', label: '克隆' },
    ])
    writeWorkspace(ledger, codexEvent, { directoryKey: 'dir-main', label: 'D:/sample/主目录', repoId: 'sample-repo' })
    writeWorkspace(ledger, claudeFinal, { directoryKey: 'dir-shared', label: '共用目录', repoId: 'sample-repo' })
    assignSelected(ledger, {
      identities: [codexEvent],
      projectId: sampleProjectId,
      repoIdsToRemember: [],
    })
    await window.loadFile(path.resolve('out/renderer/index.html'))
    const placed = await waitFor(window, sampleProjectName)
    assert(!placed.body.includes('D:/sample'), `项目行仍显示目录绝对路径：${placed.body}`)
    assert(placed.body.includes('219'), `写入归属后总计不是 219：${placed.body}`)
    assert(placed.reminder.includes('1'), `写入归属后待归属不是 1：${placed.reminder}`)
    assert(placed.expandLabels.includes(`展开${sampleProjectName}`), `没有项目展开按钮：${placed.expandLabels.join(',')}`)
    const beforeExpand = placed.footer
    const queriesBeforeExpand = queries
    await clickExpand(window, `展开${sampleProjectName}`)
    const openedProject = await waitForKey(window, `workspace:${sampleProjectId}:dir-main`)
    assert(openedProject.body.includes('主目录'), `展开后没有工作区名称：${openedProject.body}`)
    assert(!openedProject.body.includes('D:/sample'), `工作区仍显示绝对路径：${openedProject.body}`)
    await clickExpand(window, '展开主目录')
    const expanded = await waitForKey(window, `tool:${sampleProjectId}:dir-main:codex`)
    assert(expanded.expandLabels.includes(`收起${sampleProjectName}`), `项目行没有展开：${expanded.expandLabels.join(',')}`)
    assert(expanded.footer === beforeExpand, `展开改变了总计：${beforeExpand} -> ${expanded.footer}`)
    assert(queries === queriesBeforeExpand, `展开触发了新的报表查询：${queriesBeforeExpand} -> ${queries}`)
    await clickExpand(window, `收起${sampleProjectName}`)
    const collapsed = await waitForLabel(window, `展开${sampleProjectName}`)
    assert(!collapsed.expandKeys.includes(`tool:${sampleProjectId}:dir-main:codex`), `收起后仍有工具行：${collapsed.expandKeys.join(',')}`)
    assert(collapsed.footer === beforeExpand, `收起改变了总计：${collapsed.footer}`)
    assert(queries === queriesBeforeExpand, `收起触发了新的报表查询：${queries}`)

    window.setContentSize(960, 720)
    const narrow = await waitForNarrow(window)
    assert(narrow.separator === false, '窄窗口仍显示侧栏拖拽条')
    assert(narrow.sidebarWidth <= 72, `窄窗口侧栏没有收起：${narrow.sidebarWidth}`)
    assert(narrow.controls.every((item) => item.ok), `窄窗口控件不可操作：${JSON.stringify(narrow.controls)}`)
    assert(narrow.metricsOverflow === false, '窄窗口的五项用量溢出了格子')
    await clickProject(window, sampleProjectId)
    const projectScope = await waitForSnapshot(
      window,
      (page) => page.footer.includes('当前项目总计') && page.footer.includes('110') && !page.footer.includes('219'),
      '项目范围没有变成 110',
    )
    assert(projectScope.footer.includes('110'), `项目范围总计不是 110：${projectScope.footer}`)
    await clickProject(window, 'all')
    await waitForSnapshot(
      window,
      (page) => page.body.includes('用量概览') && page.body.includes('219'),
      '回到概览后总计不是 219',
    )
    await clickNamed(window, '[aria-label="管理 1 个待归属工作区"]')
    await waitFor(window, '管理待归属用量')
    await clickDialogText(window, '共用目录')
    await chooseTarget(window, sampleProjectName)
    await clickDialogText(window, '记住同一工作区的后续记录')
    await clickDialogText(window, '确认归属')
    const cleared = await waitForSnapshot(
      window,
      (page) => page.reminder === '' && !page.body.includes('管理待归属用量') && page.body.includes('219'),
      '处理最后一条后提醒或总量变了',
    )
    assert(cleared.body.includes('219'), `处理最后一条后总计不是 219：${cleared.body}`)
    const memory = readMemory(ledger)
    assert(
      memory.length === 1 && memory[0]?.repoId === 'sample-repo' && memory[0]?.projectId === sampleProjectId,
      `记住的映射没有留下：${JSON.stringify(memory)}`,
    )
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
