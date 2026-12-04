import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import type { ListedSessionFile } from './types'

export function listJsonlTree(directory: string): ListedSessionFile[] {
  const files: ListedSessionFile[] = []
  function walk(current: string): void {
    let names: string[]
    try {
      names = readdirSync(current)
    } catch {
      return
    }
    for (const name of names) {
      const child = path.join(current, name)
      let info: ReturnType<typeof statSync>
      try {
        info = statSync(child)
      } catch {
        continue
      }
      if (info.isDirectory()) {
        walk(child)
        continue
      }
      if (name.endsWith('.jsonl') && info.isFile() && info.size > 0) {
        files.push({ path: child, size: info.size, mtimeMs: Math.round(info.mtimeMs) })
      }
    }
  }
  walk(directory)
  return files
}
