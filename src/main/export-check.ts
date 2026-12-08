import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import './export-check-env'
import './env-setup'
import { calendarDay } from '../shared/calendar-day'
import { openLedgerDatabase } from './db/open-database'
import { registerReportIpc } from './ipc/report'
import { registerStandInSettings } from './ipc/settings-stand-in'
import { registerWindowIpc } from './ipc/window'
import { productionAdapters } from './services/ingestion/production-registry'
import { applyEvents } from './services/usage/apply'
import { ensureProject } from './services/usage/assignment-store'
import { claudeFinal, codexEvent } from './services/usage/examples'
import { createSqliteEventStore } from './services/usage/sqlite-store'
import { readXlsxSheets, sheetValue, type XlsxSheet } from './services/usage/read-xlsx-cells'

const sampleProjectId = 'sample-project'

function readBuildSources(directory: string): string {
  const files: string[] = []
  for (const name of readdirSync(directory, { recursive: true })) {
    const relative = String(name)
    if (relative.endsWith('.js')) {
      files.push(readFileSync(path.join(directory, relative), 'utf8'))
    }
  }
  return files.join('\n')
}
const exportDir = mkdtempSync(path.join(tmpdir(), 'ledger-xlsx-'))
const files: string[] = []

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function hashFile(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function readBook(file: string): readonly XlsxSheet[] {
  return readXlsxSheets(readFileSync(file))
}

function detailRows(sheets: readonly XlsxSheet[]): readonly (readonly (string | number | null)[])[] {
  const sheet = sheets.find((item) => item.name === '明细')
  return sheet?.rows.slice(1) ?? []
}

async function clickExport(window: BrowserWindow): Promise<void> {
  const clicked = await window.webContents.executeJavaScript(`(() => {
    const button = document.querySelector('button[aria-label="导出当前范围"]')
    if (!(button instanceof HTMLElement)) {
      return false
    }
    button.click()
    return true
  })()`)
  assert(clicked === true, '没有点到导出当前范围')
}

async function choose(window: BrowserWindow, optionText: string): Promise<void> {
  const picked = await window.webContents.executeJavaScript(`(async () => {
    const root = document.querySelector('.ant-select')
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
    await new Promise((resolve) => setTimeout(resolve, 250))
    return 'ok'
  })()`)
  assert(picked === 'ok', `未能选择${optionText}：${String(picked)}`)
}

async function waitForText(window: BrowserWindow, includes: string): Promise<void> {
  const deadline = Date.now() + 8000
  let latest = ''
  while (Date.now() < deadline) {
    latest = await window.webContents.executeJavaScript('document.body.innerText')
    if (latest.includes(includes)) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`页面没有出现「${includes}」：${latest}`)
}

async function waitForFile(index: number): Promise<string> {
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    const file = files[index]
    if (file !== undefined && existsSync(file) && statSync(file).size > 0) {
      return file
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`第 ${index + 1} 次导出没有写文件`)
}

void app.whenReady().then(async () => {
  const ledger = openLedgerDatabase()
  let exitCode = 1
  const occurredAt = new Date().toISOString()
  const today = calendarDay(occurredAt, 'Asia/Shanghai')
  try {
    const mainBundle = readFileSync(path.resolve('out/main/index.js'), 'utf8')
    const mainSources = readBuildSources(path.resolve('out/main'))
    assert(mainSources.includes('汇总'), '正式主进程构建没有带上工作簿表')
    assert(mainSources.includes('toBuffer'), '正式主进程构建没有带上 Node 写入入口')
    assert(mainBundle.includes('settings:read-startup'), '正式入口没有开机启动读取')
    assert(mainBundle.includes('settings:read-scan-mode'), '正式入口没有扫描间隔读取')
    assert(mainBundle.includes('setLoginItemSettings'), '正式入口没有登记登录项')
    applyEvents(createSqliteEventStore(ledger, 'Asia/Shanghai'), [
      { ...codexEvent, occurredAt },
      { ...claudeFinal, occurredAt },
    ])
    ensureProject(ledger, sampleProjectId, '样本项目')
    registerWindowIpc()
    registerStandInSettings([])
    let exportIndex = 0
    registerReportIpc({
      database() {
        return ledger
      },
      tools() {
        return productionAdapters.map((adapter) => adapter.descriptor)
      },
      chooseExportFile() {
        exportIndex += 1
        const filePath = path.join(exportDir, `range-${exportIndex}.xlsx`)
        files.push(filePath)
        return Promise.resolve(filePath)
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
    await waitForText(window, '219')
    await clickExport(window)
    const allFile = await waitForFile(0)
    const allHash = hashFile(allFile)
    const allSheets = readBook(allFile)
    assert(sheetValue(allSheets, '汇总', '开始日期') === today, `导出开始日期不是所选今天：${String(sheetValue(allSheets, '汇总', '开始日期'))}`)
    assert(sheetValue(allSheets, '汇总', '结束日期') === today, '导出结束日期不是所选今天')
    assert(allSheets.find((sheet) => sheet.name === '汇总')?.rows[0]?.[0] === '全部', '汇总页标题不是当前范围名称')
    assert(sheetValue(allSheets, '汇总', '范围') === '全部', '全部项目范围没有写入汇总')
    assert(sheetValue(allSheets, '汇总', '工具') === '全部', '全部工具范围没有写入汇总')
    assert(sheetValue(allSheets, '汇总', '模型') === '全部', '全部模型范围没有写入汇总')
    assert(sheetValue(allSheets, '汇总', '总量') === 219, `全部总量不是 219：${String(sheetValue(allSheets, '汇总', '总量'))}`)
    assert(sheetValue(allSheets, '汇总', '待归属条数') === 2, '全部范围的待归属条数不是 2')
    assert(sheetValue(allSheets, '汇总', '待归属总量') === 219, '全部范围的待归属总量不是 219')
    assert(
      detailRows(allSheets).length === 0,
      `全部未归属时明细应为空树：${detailRows(allSheets).map((row) => row.join('/')).join(',')}`,
    )

    await choose(window, 'Codex')
    await waitForText(window, '110')
    await clickExport(window)
    const filteredFile = await waitForFile(1)
    const filtered = readBook(filteredFile)
    assert(sheetValue(filtered, '汇总', '工具') === 'codex', `筛选后的工具不是 codex：${String(sheetValue(filtered, '汇总', '工具'))}`)
    assert(sheetValue(filtered, '汇总', '总量') === 110, `筛选后总量不是 110：${String(sheetValue(filtered, '汇总', '总量'))}`)
    assert(sheetValue(filtered, '汇总', '待归属条数') === 1, '筛选后待归属条数不是 1')
    assert(
      detailRows(filtered).length === 0,
      `筛选后仍无已归属仓库时明细应为空：${detailRows(filtered).map((row) => row.join('/')).join(',')}`,
    )

    await choose(window, '全部工具')
    await waitForText(window, '219')
    const assigned = await window.webContents.executeJavaScript(`window.api.report.assign({
      eventIds: ['codex\\u0000codex-local\\u0000codex-response-1'],
      projectId: '${sampleProjectId}',
      remember: false,
    })`)
    assert(assigned === null || assigned === undefined, `归属没有完成：${String(assigned)}`)
    await clickExport(window)
    const correctedFile = await waitForFile(2)
    const corrected = readBook(correctedFile)
    assert(hashFile(allFile) === allHash, '修正归属后原来的工作簿变了')
    assert(sheetValue(corrected, '汇总', '总量') === 219, '修正归属后总量变了')
    assert(sheetValue(corrected, '汇总', '待归属条数') === 1, '修正后待归属条数不是 1')
    assert(sheetValue(corrected, '汇总', '待归属总量') === 109, `修正后待归属总量不是 109：${String(sheetValue(corrected, '汇总', '待归属总量'))}`)
    assert(
      detailRows(corrected).some((row) => row[0] === '仓库' && row[1] === '样本项目'),
      `修正后的明细没有仓库行：${detailRows(corrected).map((row) => row.join('/')).join(',')}`,
    )
    assert(
      detailRows(corrected).some((row) => row[0] === '工具' && row[1] === 'Codex'),
      `修正后的明细没有 Codex 工具行：${detailRows(corrected).map((row) => row.join('/')).join(',')}`,
    )
    exitCode = 0
    console.log('export check ok')
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
  } finally {
    ledger.close()
    app.exit(exitCode)
  }
})
