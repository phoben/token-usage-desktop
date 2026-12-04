import assert from 'node:assert/strict'
import { closeSync, ftruncateSync, mkdtempSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createMemoryEventStore } from '../usage/memory-store'
import { metricValue } from '../usage/metric'
import { createCodexAdapter } from './sources/codex/adapter'
import { startIngestion } from './ingest'
import { scanSessionFiles, sessionPathHash } from './session-scan'
import { createMemoryCheckpointStore, type CheckpointStore } from './source-file-store'
import type { ParsedSessionFile, SourceAdapter } from './types'

test('an unchanged second scan reads no file bytes and inserts nothing', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const file = path.join(home, 'sessions', 'kept.jsonl')
  writeFileSync(file, usageLine('kept', 3), 'utf8')
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    const bytes = opened.reduce((sum, item) => sum + fileSize(item), 0)
    assert.equal(store.events().length, 1)
    opened.length = 0
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.equal(opened.reduce((sum, item) => sum + fileSize(item), 0), 0)
    assert.equal(opened.length, 0)
    assert.equal(store.events().length, 1)
    assert.ok(bytes > 0)
    const hash = sessionPathHash(file)
    assert.match(hash, /^[a-f0-9]{64}$/)
    assert.equal(hash.includes(file), false)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('an append rereads only that file and keeps the previous event', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const kept = path.join(home, 'sessions', 'kept.jsonl')
  const growing = path.join(home, 'sessions', 'growing.jsonl')
  writeFileSync(kept, usageLine('kept', 2), 'utf8')
  writeFileSync(growing, usageLine('first', 2), 'utf8')
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    opened.length = 0
    writeFileSync(growing, `${usageLine('first', 2)}\n${usageLine('second', 2)}`, 'utf8')
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.deepEqual(opened, [growing])
    assert.equal(store.events().length, 3)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a shorter file is reread and a higher revision replaces the stored usage', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const file = path.join(home, 'sessions', 'revised.jsonl')
  writeFileSync(file, `${usageLine('same', 1)}\n${' '.repeat(400)}`, 'utf8')
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    writeFileSync(file, `${usageLine('same', 1)}\n${usageLine('same', 7)}`, 'utf8')
    opened.length = 0
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.deepEqual(opened, [file])
    assert.equal(store.events().length, 1)
    assert.equal(store.events()[0]?.revision, 2)
    assert.equal(metricValue(store.events()[0]?.usage.output ?? { state: 'unknown' }), 7)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a changed modification time rereads the file without adding a row', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const file = path.join(home, 'sessions', 'touched.jsonl')
  writeFileSync(file, usageLine('touch', 2), 'utf8')
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    utimesSync(file, new Date(Date.now() + 60_000), new Date(Date.now() + 60_000))
    opened.length = 0
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.deepEqual(opened, [file])
    assert.equal(store.events().length, 1)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a later duplicate line keeps the last snapshot', async () => {
  const home = sessionHome()
  const store = createMemoryEventStore()
  const file = path.join(home, 'sessions', 'last.jsonl')
  writeFileSync(file, `${usageLine('same', 1)}\n${usageLine('same', 4)}`, 'utf8')
  try {
    await scanSessionFiles(scanOptions(createCodexAdapter(home), store, createMemoryCheckpointStore()))
    assert.equal(store.events().length, 1)
    assert.equal(store.events()[0]?.revision, 2)
    assert.equal(metricValue(store.events()[0]?.usage.output ?? { state: 'unknown' }), 4)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a disappeared file does not delete usage already stored', async () => {
  const home = sessionHome()
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const file = path.join(home, 'sessions', 'gone.jsonl')
  writeFileSync(file, usageLine('gone', 5), 'utf8')
  const adapter = createCodexAdapter(home)
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    unlinkSync(file)
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.equal(store.events().length, 1)
    assert.equal(metricValue(store.events()[0]?.usage.output ?? { state: 'unknown' }), 5)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('moving a session file parses the new path without inserting a second row', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const source = path.join(home, 'sessions', 'moved.jsonl')
  const archived = path.join(home, 'archived_sessions')
  mkdirSync(archived)
  writeFileSync(source, usageLine('moved', 6), 'utf8')
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    const destination = path.join(archived, 'moved.jsonl')
    renameSync(source, destination)
    opened.length = 0
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.deepEqual(opened, [destination])
    assert.equal(store.events().length, 1)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('an unscanned file is not stored as zero usage', async () => {
  const home = sessionHome()
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  const ready = path.join(home, 'sessions', 'ready.jsonl')
  const gap = path.join(home, 'sessions', 'gap.jsonl')
  writeFileSync(ready, usageLine('ready', 4), 'utf8')
  writeFileSync(gap, usageLine('gap', 9), 'utf8')
  const inner = createCodexAdapter(home)
  let fail = true
  const adapter: SourceAdapter = {
    ...inner,
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      if (fail && filePath === gap) {
        throw new Error('暂时读不完')
      }
      if (inner.parseSessionFile === undefined) {
        throw new Error('缺少按文件解析')
      }
      return inner.parseSessionFile(filePath)
    },
  }
  try {
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.deepEqual(
      store.events().map((event) => metricValue(event.usage.output)),
      [4],
    )
    const failed = checkpoints.get('codex', sessionPathHash(gap))
    assert.equal(failed?.complete, false)
    assert.equal(failed?.failCount, 1)
    fail = false
    await scanSessionFiles(scanOptions(adapter, store, checkpoints))
    assert.deepEqual(
      store.events().map((event) => metricValue(event.usage.output)).sort(),
      [4, 9],
    )
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('today files are parsed before older files, one file inside each commit', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const base = createMemoryCheckpointStore()
  let depth = 0
  const checkpoints: CheckpointStore = {
    get: (toolId, pathHash) => base.get(toolId, pathHash),
    save(checkpoint) {
      assert.equal(depth, 1)
      base.save(checkpoint)
    },
  }
  const recent = path.join(home, 'sessions', 'recent.jsonl')
  const older = path.join(home, 'sessions', 'older.jsonl')
  writeFileSync(recent, usageLine('recent', 1), 'utf8')
  writeFileSync(older, usageLine('older', 1), 'utf8')
  const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
  utimesSync(older, past, past)
  let writes = 0
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles({
      ...scanOptions(adapter, store, checkpoints),
      commit(work) {
        depth += 1
        work()
        depth -= 1
      },
      afterWrite() {
        writes += 1
      },
    })
    assert.deepEqual(opened, [recent, older])
    assert.equal(writes, 1)
    writes = 0
    await scanSessionFiles({
      ...scanOptions(adapter, store, checkpoints),
      afterWrite() {
        writes += 1
      },
    })
    assert.equal(writes, 0)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a parser version change rereads a file that is otherwise unchanged', async () => {
  const home = sessionHome()
  const opened: string[] = []
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  writeFileSync(path.join(home, 'sessions', 'versioned.jsonl'), usageLine('versioned', 1), 'utf8')
  const adapter = countingAdapter(home, opened)
  try {
    await scanSessionFiles({ ...scanOptions(adapter, store, checkpoints), parserVersion: 1 })
    opened.length = 0
    await scanSessionFiles({ ...scanOptions(adapter, store, checkpoints), parserVersion: 2 })
    assert.equal(opened.length, 1)
    assert.equal(store.events().length, 1)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('files at the old size ceiling are listed and collection does not read before its turn', async () => {
  const home = sessionHome()
  const big = path.join(home, 'sessions', 'big.jsonl')
  const handle = openSync(big, 'w')
  ftruncateSync(handle, 30_000_000)
  closeSync(handle)
  const listed = createCodexAdapter(home).listSessionFiles?.() ?? []
  assert.equal(listed.some((file) => file.size >= 30_000_000), true)
  rmSync(big)

  const opened: string[] = []
  const store = createMemoryEventStore()
  writeFileSync(path.join(home, 'sessions', 'small.jsonl'), usageLine('small', 1), 'utf8')
  const running = startIngestion([countingAdapter(home, opened)], store, { intervalMs: 60_000 })
  try {
    assert.equal(opened.length, 0)
    await running.whenIdle()
    assert.equal(opened.length, 1)
    running.setIntervalMs(10_000)
    assert.equal(store.events().length, 1)
  } finally {
    running.stop()
    rmSync(home, { recursive: true, force: true })
  }
})

test('the window is shown before session collection starts', () => {
  const source = readFileSync('src/main/index.ts', 'utf8')
  const showAt = source.indexOf('window.show()')
  const collectAt = source.indexOf('startCollection()')
  assert.ok(showAt > 0 && collectAt > showAt)
  const ready = source.slice(source.indexOf('void app.whenReady'))
  assert.equal(ready.includes('\n  settleOpenDays()'), false)
  assert.equal(ready.includes('\n  ingestion = startIngestion'), false)
  const sql = readFileSync('src/main/db/migrations/0004_source_files.sql', 'utf8')
  assert.match(sql, /path_hash/)
  assert.equal(sql.includes('file_path'), false)
  assert.equal(sql.includes('prompt'), false)
})

test('changing the interval does not start another read of the current file', async () => {
  const home = sessionHome()
  const store = createMemoryEventStore()
  let started = 0
  let release: () => void = () => {}
  const file = path.join(home, 'sessions', 'slow.jsonl')
  writeFileSync(file, usageLine('slow', 1), 'utf8')
  const inner = createCodexAdapter(home)
  const adapter: SourceAdapter = {
    ...inner,
    listSessionFiles: () => inner.listSessionFiles?.() ?? [],
    parseSessionFile(filePath: string) {
      started += 1
      return new Promise((resolve, reject) => {
        release = () => {
          const parse = inner.parseSessionFile
          if (parse === undefined) {
            reject(new Error('缺少按文件解析'))
            return
          }
          resolve(parse(filePath))
        }
      })
    },
  }
  const running = startIngestion([adapter], store, { intervalMs: 60_000 })
  try {
    const began = Date.now()
    while (started === 0 && Date.now() - began < 1_000) {
      await delay(10)
    }
    assert.equal(started, 1)
    running.setIntervalMs(10)
    await delay(40)
    assert.equal(started, 1)
    release()
    await running.whenIdle()
    assert.equal(store.events().length, 1)
  } finally {
    running.stop()
    rmSync(home, { recursive: true, force: true })
  }
})

test('a scan reports progress before the pass ends and commits after a write', async () => {
  const home = sessionHome()
  const store = createMemoryEventStore()
  const checkpoints = createMemoryCheckpointStore()
  writeFileSync(path.join(home, 'sessions', 'kept.jsonl'), usageLine('kept', 3), 'utf8')
  const progress: number[] = []
  const commits: number[] = []
  try {
    await scanSessionFiles({
      ...scanOptions(countingAdapter(home, []), store, checkpoints),
      onProgress() {
        progress.push(Date.now())
      },
      onCommitted() {
        commits.push(Date.now())
      },
    })
    assert.equal(progress.length >= 2, true)
    assert.equal(commits.length >= 1, true)
    assert.equal(store.events().length, 1)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

function sessionHome(): string {
  const home = mkdtempSync(path.join(tmpdir(), 'session-scan-'))
  mkdirSync(path.join(home, 'sessions'))
  return home
}

function countingAdapter(home: string, opened: string[]): SourceAdapter {
  const inner = createCodexAdapter(home)
  return {
    ...inner,
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      opened.push(filePath)
      if (inner.parseSessionFile === undefined) {
        throw new Error('缺少按文件解析')
      }
      return inner.parseSessionFile(filePath)
    },
  }
}

function scanOptions(adapter: SourceAdapter, store: ReturnType<typeof createMemoryEventStore>, checkpoints: CheckpointStore) {
  return {
    adapters: [adapter],
    store,
    checkpoints,
    timeZone: 'Asia/Shanghai',
  }
}

function usageLine(responseId: string, output: number): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    type: 'token_usage_record',
    payload: {
      response_id: responseId,
      usage: {
        input_tokens: 10,
        cached_input_tokens: 0,
        cache_write_input_tokens: 0,
        output_tokens: output,
        reasoning_output_tokens: 0,
        total_tokens: 10 + output,
      },
    },
  })
}

function fileSize(filePath: string): number {
  return readFileSync(filePath).byteLength
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}
