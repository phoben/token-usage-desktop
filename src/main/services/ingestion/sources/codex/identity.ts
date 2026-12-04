import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import type { RepositoryProfile, WorkspaceEvidence } from '../../../usage/attribution'
import { digest } from './parse'

export function repositoryIdentity(value: unknown): string | null {
  const canonical = canonicalRepository(value)
  if (canonical === null) {
    return null
  }
  return digest('repository', canonical.url)
}

export function repositoryProfile(value: unknown, git: Record<string, unknown> | null): RepositoryProfile | null {
  const canonical = canonicalRepository(value)
  if (canonical === null) {
    return null
  }
  const owner = canonical.owner
  const name = owner === null ? canonical.repo : `${owner}/${canonical.repo}`
  return {
    name,
    remoteUrl: canonical.url,
    owner,
    authorName: gitText(git, ['author_name', 'user_name']),
    authorEmail: gitText(git, ['author_email', 'user_email']),
    branch: gitText(git, ['branch']),
  }
}

export async function readLeadingEvidence(filePath: string): Promise<WorkspaceEvidence | null> {
  const stream = createReadStream(filePath, { encoding: 'utf8' })
  stream.on('error', () => {
    // 读取失败由下方迭代抛出。这里只避免错误事件无人接收。
  })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  let seen = 0
  try {
    for await (const line of lines) {
      seen += 1
      const evidence = sessionEvidenceFromLine(line)
      if (evidence !== null || seen >= 40) {
        return evidence
      }
    }
    return null
  } finally {
    lines.close()
    stream.destroy()
  }
}

export function readSessionEvidence(jsonl: string): WorkspaceEvidence | null {
  for (const line of jsonl.split('\n')) {
    const evidence = sessionEvidenceFromLine(line)
    if (evidence !== null) {
      return evidence
    }
  }
  return null
}

export function sessionEvidenceFromLine(line: string): WorkspaceEvidence | null {
  if (!line.includes('session_meta')) {
    return null
  }
  let row: unknown
  try {
    row = JSON.parse(line) as unknown
  } catch {
    return null
  }
  if (typeof row !== 'object' || row === null || Array.isArray(row)) {
    return null
  }
  const record = row as Record<string, unknown>
  if (record.type !== 'session_meta' || typeof record.payload !== 'object' || record.payload === null) {
    return null
  }
  const payload = record.payload as Record<string, unknown>
  const directory = directoryIdentity(payload.cwd)
  const git = typeof payload.git === 'object' && payload.git !== null ? (payload.git as Record<string, unknown>) : null
  const repoId = git === null ? null : repositoryIdentity(git.repository_url)
  const profile = git === null ? null : repositoryProfile(git.repository_url, git)
  if (directory === null && repoId === null) {
    return null
  }
  return {
    directoryKey: directory?.directoryKey ?? `repo:${repoId ?? 'none'}`,
    label: directory?.label ?? '仓库根',
    repoId,
    profile,
  }
}

function canonicalRepository(value: unknown): { url: string; owner: string | null; repo: string } | null {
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
  let pathname = url.pathname.replace(/\/+$/, '')
  if (pathname.endsWith('.git')) {
    pathname = pathname.slice(0, -4)
  }
  const parts = pathname.split('/').filter((part) => part.length > 0)
  const repo = parts[parts.length - 1]
  if (repo === undefined) {
    return null
  }
  const owner = parts.length >= 2 ? (parts[0] ?? null) : null
  return { url: `${url.protocol}//${url.hostname.toLowerCase()}${pathname}`, owner, repo }
}

function gitText(git: Record<string, unknown> | null, keys: readonly string[]): string | null {
  if (git === null) {
    return null
  }
  for (const key of keys) {
    const value = git[key]
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim()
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
  return { directoryKey: digest('directory', value), label: value }
}
