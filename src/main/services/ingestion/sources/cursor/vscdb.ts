import Database from 'better-sqlite3'
import type { CanonicalEvent } from '../../../usage/event'
import { known, unsupportedMetric } from '../../../usage/metric'
import { evidenceFromComposer, evidenceFromDirectory } from '../shared/path-evidence'
import type { WorkspaceEvidence } from '../../../usage/attribution'
import type { SessionStamp } from '../../../usage/session-identity'
import { sessionKey } from '../../../usage/session-identity'

const toolId = 'cursor'
const sourceId = 'cursor-composer'

export type CursorComposerContext = {
  readonly composerId: string
  readonly title: string
  readonly model: string | null
  readonly cwd: string | null
  readonly startedAt: string | null
}

export type CursorBubbleUsage = {
  readonly composerId: string
  readonly bubbleId: string
  readonly usageUuid: string | null
  readonly occurredAt: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly model: string | null
}

export type CursorVscdbParse = {
  readonly events: readonly CanonicalEvent[]
  readonly evidence: readonly WorkspaceEvidence[]
  readonly sessions: readonly SessionStamp[]
  readonly zeroTokenBubbles: number
}

export function parseCursorStateVscdb(dbPath: string): CursorVscdbParse {
  const db = new Database(dbPath, { readonly: true })
  try {
    const composers = loadComposers(db)
    const events: CanonicalEvent[] = []
    const evidenceList: WorkspaceEvidence[] = []
    const sessions: SessionStamp[] = []
    let zeroTokenBubbles = 0
    const bubbleRows = db
      .prepare("select key, value from cursorDiskKV where key like 'bubbleId:%'")
      .all() as { key: string; value: Buffer | null }[]
    for (const row of bubbleRows) {
      if (row.value === null) {
        continue
      }
      const text = row.value.toString('utf8')
      let bubble: Record<string, unknown>
      try {
        bubble = JSON.parse(text) as Record<string, unknown>
      } catch {
        continue
      }
      if (bubble.type !== 2) {
        continue
      }
      const tokenCount = bubble.tokenCount
      if (typeof tokenCount !== 'object' || tokenCount === null || Array.isArray(tokenCount)) {
        continue
      }
      const counts = tokenCount as Record<string, unknown>
      const inputTokens = whole(counts.inputTokens)
      const outputTokens = whole(counts.outputTokens)
      if (inputTokens === 0 && outputTokens === 0) {
        zeroTokenBubbles += 1
        continue
      }
      const parts = row.key.split(':')
      if (parts.length < 3) {
        continue
      }
      const composerId = parts[1]!
      const bubbleId = parts[2]!
      const composer = composers.get(composerId)
      const occurredAt = occurredAtOf(bubble, composer?.startedAt ?? null)
      const usageUuid = typeof bubble.usageUuid === 'string' ? bubble.usageUuid : null
      const eventKey = usageUuid ?? `${composerId}:${bubbleId}`
      const bubbleModel = modelName(bubble.modelInfo)
      const model = bubbleModel ?? composer?.model ?? null
      const evidence =
        composer?.cwd !== null && composer?.cwd !== undefined
          ? evidenceFromDirectory(composer.cwd)
          : evidenceFromComposer(composerId, composer?.title ?? 'Cursor 对话', null)
      events.push({
        toolId,
        sourceId,
        eventKey,
        occurredAt,
        model,
        revision: 1,
        usage: {
          uncachedInput: known(inputTokens),
          cacheRead: unsupportedMetric,
          cacheWrite: unsupportedMetric,
          output: known(outputTokens),
        },
      })
      evidenceList.push(evidence)
      if (!sessions.some((item) => item.sessionKey === sessionKey(toolId, composerId))) {
        sessions.push({
          sessionKey: sessionKey(toolId, composerId),
          startedAt: composer?.startedAt ?? occurredAt,
          title: composer?.title?.slice(0, 80) ?? '',
        })
      }
    }
    return { events, evidence: evidenceList, sessions, zeroTokenBubbles }
  } finally {
    db.close()
  }
}

function loadComposers(db: Database.Database): Map<string, CursorComposerContext> {
  const map = new Map<string, CursorComposerContext>()
  const rows = db
    .prepare("select key, value from cursorDiskKV where key like 'composerData:%'")
    .all() as { key: string; value: Buffer | null }[]
  for (const row of rows) {
    if (row.value === null) {
      continue
    }
    const composerId = row.key.slice('composerData:'.length)
    let record: Record<string, unknown>
    try {
      record = JSON.parse(row.value.toString('utf8')) as Record<string, unknown>
    } catch {
      continue
    }
    const modelConfig = record.modelConfig
    const model =
      typeof modelConfig === 'object' &&
      modelConfig !== null &&
      !Array.isArray(modelConfig) &&
      typeof (modelConfig as Record<string, unknown>).modelName === 'string'
        ? ((modelConfig as Record<string, unknown>).modelName as string)
        : null
    const cwd = cwdFromComposer(record) ?? cwdFromHeader(db, composerId)
    const createdAt = whole(record.createdAt)
    map.set(composerId, {
      composerId,
      title: typeof record.name === 'string' ? record.name : 'Cursor 对话',
      model,
      cwd,
      startedAt: createdAt === undefined ? null : new Date(createdAt).toISOString(),
    })
  }
  return map
}

function cwdFromHeader(db: Database.Database, composerId: string): string | null {
  const row = db.prepare('select value from composerHeaders where composerId = ?').get(composerId) as
    | { value: string | null }
    | undefined
  if (row?.value === null || row?.value === undefined) {
    return null
  }
  try {
    const header = JSON.parse(row.value) as Record<string, unknown>
    return cwdFromComposer(header)
  } catch {
    return null
  }
}

function cwdFromComposer(record: Record<string, unknown>): string | null {
  const draftTarget = record.draftTarget
  if (typeof draftTarget === 'object' && draftTarget !== null && !Array.isArray(draftTarget)) {
    const env = (draftTarget as Record<string, unknown>).environment
    if (typeof env === 'object' && env !== null && !Array.isArray(env)) {
      const uri = (env as Record<string, unknown>).uri
      if (typeof uri === 'object' && uri !== null && !Array.isArray(uri)) {
        const fsPath = (uri as Record<string, unknown>).fsPath
        if (typeof fsPath === 'string' && fsPath.length > 0) {
          return fsPath
        }
        const pathValue = (uri as Record<string, unknown>).path
        if (typeof pathValue === 'string' && pathValue.length > 0) {
          return pathValue.replace(/\//g, '\\')
        }
      }
    }
  }
  return null
}

function occurredAtOf(bubble: Record<string, unknown>, fallbackIso: string | null): string {
  const timing = bubble.timingInfo
  if (typeof timing === 'object' && timing !== null && !Array.isArray(timing)) {
    const settle = whole((timing as Record<string, unknown>).clientSettleTime)
    if (settle !== undefined) {
      return new Date(settle).toISOString()
    }
    const send = whole((timing as Record<string, unknown>).clientRpcSendTime)
    if (send !== undefined) {
      return new Date(send).toISOString()
    }
  }
  if (fallbackIso !== null) {
    return fallbackIso
  }
  return new Date().toISOString()
}

function modelName(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  const name = (value as Record<string, unknown>).modelName
  return typeof name === 'string' && name.length > 0 ? name : null
}

function whole(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0
  }
  const rounded = Math.round(value)
  return rounded < 0 ? 0 : rounded
}

export { sourceId as cursorSourceId }