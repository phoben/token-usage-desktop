import type { WorkspaceEvidence } from '../../../usage/attribution'
import { digest } from './parse'

export function repositoryIdentity(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:' && url.protocol !== 'ssh:') {
    return null
  }
  if (url.hostname.length === 0) {
    return null
  }
  url.username = ''
  url.password = ''
  url.hash = ''
  url.search = ''
  let pathname = url.pathname.replace(/\/+$/, '')
  if (pathname.endsWith('.git')) {
    pathname = pathname.slice(0, -4)
  }
  if (pathname.length === 0) {
    return null
  }
  return digest('repository', `${url.protocol}//${url.hostname.toLowerCase()}${pathname}`)
}

export function readSessionEvidence(jsonl: string): WorkspaceEvidence | null {
  for (const line of jsonl.split('\n')) {
    if (!line.includes('session_meta')) {
      continue
    }
    let row: unknown
    try {
      row = JSON.parse(line) as unknown
    } catch {
      continue
    }
    if (typeof row !== 'object' || row === null || Array.isArray(row)) {
      continue
    }
    const record = row as Record<string, unknown>
    if (record.type !== 'session_meta' || typeof record.payload !== 'object' || record.payload === null) {
      continue
    }
    const payload = record.payload as Record<string, unknown>
    const directory = directoryIdentity(payload.cwd)
    const git = typeof payload.git === 'object' && payload.git !== null ? (payload.git as Record<string, unknown>) : null
    const repoId = git === null ? null : repositoryIdentity(git.repository_url)
    if (directory === null && repoId === null) {
      continue
    }
    return {
      directoryKey: directory?.directoryKey ?? `repo:${repoId ?? 'none'}`,
      label: directory?.label ?? '仓库根',
      repoId,
    }
  }
  return null
}

function directoryIdentity(value: unknown): { directoryKey: string; label: string } | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null
  }
  if (!value.includes('/') && !value.includes('\\') && !/^[A-Za-z]:/.test(value)) {
    return null
  }
  const directoryKey = digest('directory', value)
  return { directoryKey, label: `目录 ${directoryKey.slice(0, 4)}` }
}
