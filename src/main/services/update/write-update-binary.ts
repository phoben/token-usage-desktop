import { createWriteStream } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Transform, type Readable } from 'node:stream'

export async function writeUpdateBinaryFromReadable(
  body: Readable,
  destination: string,
  contentLength: number | null,
  onProgress: (downloadedBytes: number, contentLength: number | null) => void,
): Promise<void> {
  await mkdir(path.dirname(destination), { recursive: true })

  let downloadedBytes = 0
  const progress = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      downloadedBytes += chunk.length
      onProgress(downloadedBytes, contentLength)
      callback(null, chunk)
    },
  })

  await pipeline(body, progress, createWriteStream(destination))

  const written = (await stat(destination)).size
  if (downloadedBytes !== written) {
    downloadedBytes = written
  }
  if (contentLength !== null && written !== contentLength) {
    throw new Error('update download incomplete')
  }
  onProgress(downloadedBytes, contentLength)
}
