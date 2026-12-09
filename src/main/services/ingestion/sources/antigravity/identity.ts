import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { RepositoryProfile, WorkspaceEvidence } from '../../../usage/attribution'

export type AntigravityRawWorkspace = {
  readonly workspaceUri: string | null
  readonly gitRootUri: string | null
  readonly repoUrl: string | null
  readonly branch: string | null
  readonly cwdUri: string | null
}

type CanonicalRepository = {
  readonly url: string
  readonly owner: string | null
  readonly repo: string
}

const scpRemotePattern = /^([^@/\s]+)@([^:/\s]+):(.+)$/

/**
 * 将 `file://` URI（含中文百分号编码）解码为规范化的 Windows 本地路径。
 */
export function decodeLocalFileUri(uri: string | null): string | null {
  if (uri === null || uri.trim().length === 0) {
    return null
  }
  const trimmed = uri.trim()
  if (trimmed.toLowerCase().startsWith('file://')) {
    try {
      const localPath = fileURLToPath(trimmed)
      return normalizeDirectoryLabel(localPath)
    } catch {
      return null
    }
  }
  if (trimmed.includes('/') || trimmed.includes('\\') || /^[A-Za-z]:/.test(trimmed)) {
    return normalizeDirectoryLabel(trimmed)
  }
  return null
}

/**
 * 规范化 Git 远程地址（支持 https/http/ssh 与 SCP `git@host:owner/repo.git`），剥离账号凭据。
 */
export function canonicalizeAntigravityRepository(rawUrl: string | null): CanonicalRepository | null {
  if (rawUrl === null) {
    return null
  }
  const trimmed = rawUrl.trim()
  if (trimmed.length === 0) {
    return null
  }
  const normalizedInput = rewriteScpToSsh(trimmed)
  let parsed: URL
  try {
    parsed = new URL(normalizedInput)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'ssh:') {
    return null
  }
  if (parsed.hostname.length === 0) {
    return null
  }
  let pathname = parsed.pathname.replace(/\/+$/, '')
  if (pathname.endsWith('.git')) {
    pathname = pathname.slice(0, -4)
  }
  const parts = pathname.split('/').filter((part) => part.length > 0)
  const repo = parts[parts.length - 1]
  if (repo === undefined || repo.length === 0) {
    return null
  }
  const owner = parts.length >= 2 ? (parts[0] ?? null) : null
  return {
    url: `${parsed.protocol}//${parsed.hostname.toLowerCase()}${pathname}`,
    owner,
    repo,
  }
}

/**
 * 与 `sources/codex/identity.ts` 完全同构的仓库哈希：sha256('repository\0' + canonicalUrl)。
 */
export function antigravityRepositoryIdentity(rawUrl: string | null): string | null {
  const canonical = canonicalizeAntigravityRepository(rawUrl)
  if (canonical === null) {
    return null
  }
  return createHash('sha256').update('repository').update('\0').update(canonical.url).digest('hex')
}

export function antigravityWorkspaceEvidence(raw: AntigravityRawWorkspace | null): WorkspaceEvidence | null {
  if (raw === null) {
    return null
  }
  const localDir =
    decodeLocalFileUri(raw.workspaceUri) ??
    decodeLocalFileUri(raw.gitRootUri) ??
    decodeLocalFileUri(raw.cwdUri)
  const canonical = canonicalizeAntigravityRepository(raw.repoUrl)
  const repoId =
    canonical === null
      ? null
      : createHash('sha256').update('repository').update('\0').update(canonical.url).digest('hex')

  if (localDir === null && repoId === null) {
    return null
  }

  const profile: RepositoryProfile | null =
    canonical === null
      ? null
      : {
          name: canonical.owner === null ? canonical.repo : `${canonical.owner}/${canonical.repo}`,
          remoteUrl: canonical.url,
          owner: canonical.owner,
          authorName: null,
          authorEmail: null,
          branch: cleanBranch(raw.branch),
        }

  return {
    directoryKey:
      localDir !== null
        ? createHash('sha256').update('directory').update('\0').update(localDir.toLowerCase()).digest('hex')
        : `repo:${repoId ?? 'none'}`,
    label: localDir ?? '仓库根',
    repoId,
    profile,
  }
}

function rewriteScpToSsh(value: string): string {
  if (value.includes('://')) {
    return value
  }
  const match = scpRemotePattern.exec(value)
  if (match === null) {
    return value
  }
  const user = match[1]
  const host = match[2]
  const repoPath = match[3]
  if (user === undefined || host === undefined || repoPath === undefined) {
    return value
  }
  return `ssh://${user}@${host}/${repoPath.replace(/^\/+/, '')}`
}

function normalizeDirectoryLabel(localPath: string): string | null {
  const trimmed = localPath.trim()
  if (trimmed.length === 0) {
    return null
  }
  return path.win32.normalize(trimmed)
}

function cleanBranch(branch: string | null): string | null {
  if (branch === null) {
    return null
  }
  const trimmed = branch.trim()
  return trimmed.length === 0 ? null : trimmed
}
