import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { compactDirectories } from './directory-exclusion'

const fileName = 'excluded-directories'

export function readExcludedDirectories(userData: string): readonly string[] {
  try {
    return compactDirectories(parseDirectoryList(readFileSync(path.join(userData, fileName), 'utf8')))
  } catch (error) {
    if (error instanceof Error && error.message === '排除目录过多') {
      return []
    }
    return []
  }
}

export function writeExcludedDirectories(userData: string, directories: readonly string[]): readonly string[] {
  const saved = compactDirectories(directories)
  writeFileSync(path.join(userData, fileName), `${JSON.stringify(saved)}\n`, 'utf8')
  return saved
}

function parseDirectoryList(text: string): string[] {
  const value: unknown = JSON.parse(text)
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    return []
  }
  return value
}
