import { createWriteStream } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { net } from 'electron'

export async function fetchUpdateText(url: string): Promise<string> {
  const response = await net.fetch(url, { redirect: 'error' })
  if (!response.ok) {
    throw new Error('update manifest fetch failed')
  }
  return response.text()
}

export async function fetchUpdateBinary(
  url: string,
  destination: string,
  onProgress: (downloadedBytes: number, contentLength: number | null) => void,
): Promise<void> {
  const response = await net.fetch(url, { redirect: 'error' })
  if (!response.ok || response.body === null) {
    throw new Error('update download failed')
  }
  const contentLengthHeader = response.headers.get('content-length')
  const contentLength = contentLengthHeader === null ? null : Number(contentLengthHeader)
  let downloadedBytes = 0
  const reader = Readable.fromWeb(response.body as never)
  reader.on('data', (chunk: Buffer) => {
    downloadedBytes += chunk.length
    onProgress(downloadedBytes, Number.isFinite(contentLength) ? contentLength : null)
  })
  await mkdir(path.dirname(destination), { recursive: true })
  await pipeline(reader, createWriteStream(destination))
  const written = (await stat(destination)).size
  if (downloadedBytes !== written) {
    downloadedBytes = written
  }
  if (Number.isFinite(contentLength) && written !== contentLength) {
    throw new Error('update download incomplete')
  }
  onProgress(downloadedBytes, Number.isFinite(contentLength) ? contentLength : null)
}
