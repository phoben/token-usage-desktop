import { statSync } from 'node:fs'
import type BetterSqlite3 from 'better-sqlite3'
import { hasEventWorkspace } from '../../../usage/assignment-store'
import type { CheckpointStore } from '../../source-file-store'
import { sessionPathHash } from '../../session-scan'
import type { EventEvidence, ParsedSessionFile, SourceAdapter } from '../../types'
import { antigravityToolId } from './parse'
import { conversationContextFromTranscriptPath } from './paths'

const lastAppliedCompanionFingerprint = new Map<string, string>()

export function filterMissingWorkspaceEvidence(
  database: BetterSqlite3.Database,
  evidence: readonly EventEvidence[],
): readonly EventEvidence[] {
  return evidence.filter((item) => !hasEventWorkspace(database, item))
}

export function companionDbFingerprint(companionDbPath: string): string | null {
  try {
    const stat = statSync(companionDbPath)
    return `${stat.size}:${Math.round(stat.mtimeMs)}`
  } catch {
    return null
  }
}

/**
 * 对已入账但缺少 event_workspaces 的 Antigravity 事件补写伴生 db 中的工作区证据。
 */
export async function reconcileAntigravityTranscriptWorkspace(
  database: BetterSqlite3.Database,
  parseSessionFile: (filePath: string) => Promise<ParsedSessionFile>,
  filePath: string,
  attribute: (evidence: readonly EventEvidence[]) => void,
): Promise<boolean> {
  let parsed: ParsedSessionFile
  try {
    parsed = await parseSessionFile(filePath)
  } catch {
    return false
  }
  const missing = filterMissingWorkspaceEvidence(database, parsed.evidence)
  if (missing.length === 0) {
    return false
  }
  try {
    attribute(missing)
  } catch {
    return false
  }
  return true
}

/**
 * transcript 检查点未变时，若伴生 conversations db 更新则补归属，避免首扫缺 db 后永不回填。
 */
export async function reconcileSkippedAntigravityFile(
  database: BetterSqlite3.Database,
  parseSessionFile: (filePath: string) => Promise<ParsedSessionFile>,
  filePath: string,
  attribute: (evidence: readonly EventEvidence[]) => void,
): Promise<boolean> {
  const { companionDbPath } = conversationContextFromTranscriptPath(filePath)
  if (companionDbPath === null) {
    return false
  }
  const fingerprint = companionDbFingerprint(companionDbPath)
  if (fingerprint === null) {
    return false
  }
  const pathHash = sessionPathHash(filePath)
  if (lastAppliedCompanionFingerprint.get(pathHash) === fingerprint) {
    return false
  }
  const changed = await reconcileAntigravityTranscriptWorkspace(database, parseSessionFile, filePath, attribute)
  lastAppliedCompanionFingerprint.set(pathHash, fingerprint)
  return changed
}

export async function backfillAntigravityWorkspaces(options: {
  readonly database: BetterSqlite3.Database
  readonly adapters: readonly SourceAdapter[]
  readonly checkpoints: CheckpointStore
  readonly attribute: (evidence: readonly EventEvidence[]) => void
}): Promise<boolean> {
  let changed = false
  for (const adapter of options.adapters) {
    if (adapter.descriptor.toolId !== antigravityToolId) {
      continue
    }
    const list = adapter.listSessionFiles
    const parse = adapter.parseSessionFile
    if (list === undefined || parse === undefined) {
      continue
    }
    let files: ReturnType<typeof list> = []
    try {
      files = list()
    } catch {
      continue
    }
    for (const file of files) {
      const saved = options.checkpoints.get(adapter.descriptor.toolId, sessionPathHash(file.path))
      if (saved === null || !saved.complete) {
        continue
      }
      await new Promise<void>((resolve) => {
        setImmediate(resolve)
      })
      if (
        await reconcileSkippedAntigravityFile(options.database, (path) => parse(path), file.path, options.attribute)
      ) {
        changed = true
      }
    }
  }
  return changed
}

/** 测试用：清空伴生 db 指纹缓存。 */
export function resetAntigravityWorkspaceBackfillCacheForTests(): void {
  lastAppliedCompanionFingerprint.clear()
}