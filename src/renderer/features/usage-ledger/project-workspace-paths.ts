export function isAbsoluteWorkspacePath(label: string): boolean {
  return label.includes('/') || label.includes('\\') || /^[A-Za-z]:/.test(label)
}

export function absoluteWorkspacePaths(labels: readonly string[]): string[] {
  const paths: string[] = []
  for (const label of labels) {
    if (isAbsoluteWorkspacePath(label) && !paths.includes(label)) {
      paths.push(label)
    }
  }
  return paths
}

export function workspacePathsToExclude(paths: readonly string[], excludedDirectories: readonly string[]): string[] {
  return paths.filter((workspace) => !isUnderExcludedRoot(workspace, excludedDirectories))
}

function isUnderExcludedRoot(workspace: string, excludedDirectories: readonly string[]): boolean {
  const target = normalizeComparablePath(workspace)
  if (target === null) {
    return false
  }
  for (const directory of excludedDirectories) {
    const root = normalizeComparablePath(directory)
    if (root === null) {
      continue
    }
    if (target === root || target.startsWith(`${root}\\`)) {
      return true
    }
  }
  return false
}

function normalizeComparablePath(input: string): string | null {
  const trimmed = input.trim()
  if (trimmed.length === 0) {
    return null
  }
  let normalized = trimmed.replace(/\//g, '\\')
  if (/^[A-Za-z]:$/.test(normalized)) {
    return normalized.toLowerCase()
  }
  normalized = normalized.replace(/\\+$/u, '')
  if (!/^[A-Za-z]:\\/.test(normalized) && !normalized.startsWith('\\\\')) {
    return null
  }
  return normalized.toLowerCase()
}