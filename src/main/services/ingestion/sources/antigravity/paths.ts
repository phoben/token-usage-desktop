import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import type { ListedSessionFile } from '../../types'

export type AntigravityRootSpec = {
  readonly kind: 'direct' | 'container'
  readonly path: string
}

export type AntigravityTranscriptContext = {
  readonly conversationId: string
  readonly companionDbPath: string | null
}

/**
 * 默认三处同构根目录：独立 CLI、Orca 托管会话容器、桌面端 App/IDE。
 */
export function defaultAntigravityRoots(
  userHome: string = homedir(),
  appDataDir: string = process.env.APPDATA ?? path.join(userHome, 'AppData', 'Roaming'),
): readonly AntigravityRootSpec[] {
  return [
    { kind: 'direct', path: path.join(userHome, '.gemini', 'antigravity-cli') },
    { kind: 'container', path: path.join(appDataDir, 'orca', 'agy-sessions') },
    { kind: 'direct', path: path.join(userHome, '.gemini', 'antigravity') },
  ]
}

/**
 * 解析采集根目录；设置 `TOKEN_USAGE_ANTIGRAVITY_HOME` 时仅扫描覆盖路径。
 */
export function resolveAntigravityRoots(
  overrideEnv: string | undefined = process.env.TOKEN_USAGE_ANTIGRAVITY_HOME,
  userHome?: string,
  appDataDir?: string,
): readonly AntigravityRootSpec[] {
  if (overrideEnv !== undefined && overrideEnv.trim().length > 0) {
    const entries = overrideEnv
      .split(path.delimiter)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
    if (entries.length > 0) {
      return entries.map((entryPath) => ({ kind: 'direct', path: entryPath }))
    }
  }
  return defaultAntigravityRoots(userHome, appDataDir)
}

/**
 * 多目录探测聚合：任一可读即 readable；全缺失为 not-found；存在但均不可读为 denied。
 */
export function probeAntigravityRoots(roots: readonly AntigravityRootSpec[]): 'readable' | 'not-found' | 'denied' {
  let sawReadable = false
  let sawDenied = false
  for (const root of roots) {
    const status = probeSingleRoot(root.path)
    if (status === 'readable') {
      sawReadable = true
    } else if (status === 'denied') {
      sawDenied = true
    }
  }
  if (sawReadable) {
    return 'readable'
  }
  if (sawDenied) {
    return 'denied'
  }
  return 'not-found'
}

function probeSingleRoot(rootPath: string): 'readable' | 'missing' | 'denied' {
  try {
    const info = statSync(rootPath)
    if (!info.isDirectory()) {
      return 'denied'
    }
    readdirSync(rootPath)
    return 'readable'
  } catch (error) {
    if (isMissingError(error)) {
      return 'missing'
    }
    return 'denied'
  }
}

/**
 * 枚举全部非空 `brain/<conversationId>/.system_generated/logs/transcript.jsonl`。
 */
export function listAntigravityTranscriptFiles(roots: readonly AntigravityRootSpec[]): ListedSessionFile[] {
  const seen = new Set<string>()
  const files: ListedSessionFile[] = []

  const addIfTranscript = (appRoot: string): void => {
    const brainDir = path.join(appRoot, 'brain')
    let entries: string[]
    try {
      entries = readdirSync(brainDir)
    } catch {
      return
    }
    for (const entry of entries) {
      const candidate = path.join(brainDir, entry, '.system_generated', 'logs', 'transcript.jsonl')
      let info: ReturnType<typeof statSync>
      try {
        info = statSync(candidate)
      } catch {
        continue
      }
      if (!info.isFile() || info.size <= 0) {
        continue
      }
      const resolved = path.resolve(candidate)
      const normalized = resolved.toLowerCase()
      if (seen.has(normalized)) {
        continue
      }
      seen.add(normalized)
      files.push({
        path: resolved,
        size: info.size,
        mtimeMs: Math.round(info.mtimeMs),
      })
    }
  }

  for (const root of roots) {
    if (root.kind === 'container') {
      collectContainerRoot(root.path, addIfTranscript)
      continue
    }
    addIfTranscript(root.path)
    if (!hasBrainDir(root.path)) {
      collectContainerRoot(root.path, addIfTranscript)
    }
  }
  return files
}

function collectContainerRoot(containerPath: string, onAppRoot: (appRoot: string) => void): void {
  let children: string[]
  try {
    children = readdirSync(containerPath)
  } catch {
    return
  }
  for (const child of children) {
    const childPath = path.join(containerPath, child)
    try {
      if (!statSync(childPath).isDirectory()) {
        continue
      }
    } catch {
      continue
    }
    onAppRoot(childPath)
  }
}

function hasBrainDir(rootPath: string): boolean {
  try {
    return statSync(path.join(rootPath, 'brain')).isDirectory()
  } catch {
    return false
  }
}

/**
 * 从 transcript.jsonl 路径还原会话 ID 与伴生 conversations/<id>.db 路径。
 */
export function conversationContextFromTranscriptPath(filePath: string): AntigravityTranscriptContext {
  const resolved = path.resolve(filePath)
  const logsDir = path.dirname(resolved)
  const systemGeneratedDir = path.dirname(logsDir)
  const conversationDir = path.dirname(systemGeneratedDir)
  const brainDir = path.dirname(conversationDir)
  const appRoot = path.dirname(brainDir)
  const conversationId = path.basename(conversationDir)
  if (
    path.basename(resolved) === 'transcript.jsonl' &&
    path.basename(logsDir) === 'logs' &&
    path.basename(systemGeneratedDir) === '.system_generated' &&
    path.basename(brainDir) === 'brain' &&
    conversationId.length > 0
  ) {
    return {
      conversationId,
      companionDbPath: path.join(appRoot, 'conversations', `${conversationId}.db`),
    }
  }
  return {
    conversationId: createHash('sha256').update(resolved).digest('hex'),
    companionDbPath: null,
  }
}

function isMissingError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}
