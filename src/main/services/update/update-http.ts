import { net } from 'electron'
import { Readable } from 'node:stream'
import { writeUpdateBinaryFromReadable } from './write-update-binary'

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
  const parsedLength = contentLengthHeader === null ? Number.NaN : Number(contentLengthHeader)
  const contentLength = Number.isFinite(parsedLength) ? parsedLength : null
  const reader = Readable.fromWeb(response.body as never)
  await writeUpdateBinaryFromReadable(reader, destination, contentLength, onProgress)
}
