import { isInsideDirectory } from '../../directory-exclusion'
import { readAntigravityWorkspacePath } from './sources/antigravity/meta-db'
import { readLeadingEvidence } from './sources/codex/identity'

export function isExcludedByPath(filePath: string, excluded: readonly string[]): boolean {
  return excluded.some((directory) => isInsideDirectory(directory, filePath))
}

export async function isExcludedSessionFile(filePath: string, excluded: readonly string[]): Promise<boolean> {
  if (excluded.length === 0) {
    return false
  }
  if (isExcludedByPath(filePath, excluded)) {
    return true
  }
  try {
    const antigravityWorkspace = readAntigravityWorkspacePath(filePath)
    if (antigravityWorkspace !== null && excluded.some((directory) => isInsideDirectory(directory, antigravityWorkspace))) {
      return true
    }
    const evidence = await readLeadingEvidence(filePath)
    return evidence !== null && excluded.some((directory) => isInsideDirectory(directory, evidence.label))
  } catch {
    return false
  }
}