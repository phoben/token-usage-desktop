import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'

export async function forEachLine(filePath: string, onLine: (line: string) => void): Promise<void> {
  const stream = createReadStream(filePath, { encoding: 'utf8' })
  stream.on('error', () => {
    // 读取失败由下方迭代抛出。这里只避免错误事件无人接收。
  })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  try {
    for await (const line of lines) {
      onLine(line)
    }
  } finally {
    lines.close()
  }
}
