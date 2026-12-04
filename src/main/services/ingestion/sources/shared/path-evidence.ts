import { createHash } from 'node:crypto'
import path from 'node:path'
import type { WorkspaceEvidence } from '../../../usage/attribution'

export function evidenceFromDirectory(cwd: string): WorkspaceEvidence {
  const resolved = path.win32.normalize(path.resolve(cwd))
  const directoryKey = createHash('sha256')
    .update('directory')
    .update('\0')
    .update(resolved.toLowerCase())
    .digest('hex')
  return {
    directoryKey,
    label: resolved,
    repoId: null,
    profile: null,
  }
}

export function evidenceFromComposer(composerId: string, label: string, cwd: string | null): WorkspaceEvidence {
  if (cwd !== null && cwd.length > 0) {
    return evidenceFromDirectory(cwd)
  }
  const directoryKey = createHash('sha256').update('cursor-composer').update('\0').update(composerId).digest('hex')
  return {
    directoryKey,
    label: label.length > 0 ? label : 'Cursor 对话',
    repoId: null,
    profile: null,
  }
}