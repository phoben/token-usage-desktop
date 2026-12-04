import path from 'node:path'

const maxExcludedDirectories = 100

export function isInsideDirectory(root: string, candidate: string): boolean {
  const base = normalizeDirectory(root)
  const target = normalizeDirectory(candidate)
  if (base === null || target === null) {
    return false
  }
  const left = comparePath(base)
  const right = comparePath(target)
  if (left === right) {
    return true
  }
  const prefix = left.endsWith(path.sep) ? left : `${left}${path.sep}`
  return right.startsWith(prefix)
}

export function normalizeDirectory(input: string): string | null {
  const trimmed = input.trim()
  if (trimmed.length === 0 || !path.isAbsolute(trimmed)) {
    return null
  }
  const resolved = path.resolve(trimmed)
  if (/^[A-Za-z]:\\$/.test(resolved) || resolved === path.sep) {
    return resolved
  }
  return resolved.replace(/[\\/]+$/, '')
}

export function compactDirectories(inputs: readonly string[]): string[] {
  const normalized = [...new Set(inputs.flatMap((input) => {
    const directory = normalizeDirectory(input)
    return directory === null ? [] : [directory]
  }))]
  if (normalized.length > maxExcludedDirectories) {
    throw new Error('排除目录过多')
  }
  return normalized
    .filter((directory) => !normalized.some((other) => other !== directory && isInsideDirectory(other, directory)))
    .sort((left, right) => left.localeCompare(right, 'zh-CN'))
}

function comparePath(directory: string): string {
  return process.platform === 'win32' ? directory.toLowerCase() : directory
}
