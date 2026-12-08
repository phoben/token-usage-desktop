import assert from 'node:assert/strict'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import test from 'node:test'
import { writeUpdateBinaryFromReadable } from './write-update-binary'

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await import('node:fs/promises').then((fs) =>
    fs.mkdtemp(path.join(os.tmpdir(), 'token-usage-write-update-')),
  )
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function fastReadable(totalBytes: number, chunkSize: number): Readable {
  let sent = 0
  const chunk = Buffer.alloc(chunkSize, 7)
  return new Readable({
    read() {
      while (sent < totalBytes) {
        const size = Math.min(chunkSize, totalBytes - sent)
        sent += size
        if (!this.push(size === chunkSize ? chunk : chunk.subarray(0, size))) {
          return
        }
      }
      this.push(null)
    },
  })
}

test('writeUpdateBinaryFromReadable writes every byte through the progress transform', async () => {
  await withTempDir(async (dir) => {
    const totalBytes = 2 * 1024 * 1024
    const destination = path.join(dir, 'nested', 'installer.exe')
    const progress: number[] = []
    const source = fastReadable(totalBytes, 64 * 1024)

    await writeUpdateBinaryFromReadable(source, destination, totalBytes, (downloadedBytes) => {
      progress.push(downloadedBytes)
    })

    const written = (await readFile(destination)).length
    assert.equal(written, totalBytes)
    assert.equal(progress.at(-1), totalBytes)
    assert.ok((progress[0] ?? 0) > 0)
  })
})

test('legacy data-listener race drops bytes before pipeline attaches', async () => {
  await withTempDir(async (dir) => {
    const totalBytes = 1 * 1024 * 1024
    const destination = path.join(dir, 'lost.exe')
    await mkdir(dir, { recursive: true })

    const source = fastReadable(totalBytes, 64 * 1024)
    let counted = 0
    source.on('data', (chunk: Buffer) => {
      counted += chunk.length
    })
    await new Promise<void>((resolve) => setImmediate(resolve))
    await pipeline(source, createWriteStream(destination))

    const written = (await stat(destination)).size
    assert.equal(counted, totalBytes)
    assert.ok(written < totalBytes, `expected lost bytes, wrote ${written}`)
  })
})

test('writeUpdateBinaryFromReadable rejects incomplete downloads', async () => {
  await withTempDir(async (dir) => {
    const destination = path.join(dir, 'short.exe')
    const source = Readable.from([Buffer.from('abc')])
    await assert.rejects(
      () => writeUpdateBinaryFromReadable(source, destination, 1024, () => undefined),
      /incomplete/,
    )
  })
})
