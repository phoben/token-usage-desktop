import type { CanonicalTurnDuration } from '../../../usage/turn-duration'
import { turnKey } from '../../../usage/turn-duration'
import { known, unknownMetric } from '../../../usage/metric'
import { sessionKey } from '../../../usage/session-identity'

const toolId = 'codex'

type Draft = {
  readonly turnKey: string
  readonly endedAt: string
  readonly model: string | null
  readonly durationMs: number | null
  revision: number
}

export function createCodexDurationParser(sourceId: string): {
  push(line: string): void
  finish(sessionKeyValue: string | null): CanonicalTurnDuration[]
} {
  const models = new Map<string, string | null>()
  const drafts = new Map<string, Draft>()
  let sessionNativeId: string | null = null

  return {
    push(line: string) {
      if (line.trim().length === 0) {
        return
      }
      let row: unknown
      try {
        row = JSON.parse(line) as unknown
      } catch {
        return
      }
      if (!isRecord(row)) {
        return
      }
      const occurredAt = iso(row.timestamp)
      if (row.type === 'session_meta' && isRecord(row.payload)) {
        const native = text(row.payload.id) ?? text(row.payload.session_id)
        if (native !== null) {
          sessionNativeId = native
        }
        return
      }
      if (row.type === 'turn_context' && isRecord(row.payload)) {
        rememberModel(models, row.payload)
        return
      }
      if (row.type !== 'event_msg' || !isRecord(row.payload)) {
        return
      }
      const payload = row.payload
      const kind = payload.type
      if (kind !== 'task_complete' && kind !== 'turn_complete' && kind !== 'turn_aborted') {
        return
      }
      const nativeTurnId = text(payload.turn_id)
      if (nativeTurnId === null || occurredAt === null) {
        return
      }
      const rootTurnId = text(payload.root_turn_id)
      if (rootTurnId !== null && rootTurnId !== nativeTurnId) {
        return
      }
      const key = turnKey(toolId, nativeTurnId)
      const model = models.get(nativeTurnId) ?? null
      const durationMs = readDurationMs(payload)
      const existing = drafts.get(key)
      const revision = existing === undefined ? 1 : existing.revision + 1
      drafts.set(key, {
        turnKey: key,
        endedAt: occurredAt,
        model,
        durationMs,
        revision,
      })
    },
    finish(sessionKeyValue: string | null) {
      const resolved =
        sessionKeyValue ??
        (sessionNativeId === null ? null : sessionKey(toolId, sessionNativeId))
      if (resolved === null || resolved.length === 0) {
        return []
      }
      return [...drafts.values()].map((draft) => ({
        toolId,
        sourceId,
        turnKey: draft.turnKey,
        sessionKey: resolved,
        endedAt: draft.endedAt,
        model: draft.model,
        revision: draft.revision,
        duration: draft.durationMs === null ? unknownMetric : known(draft.durationMs),
      }))
    },
  }
}

function readDurationMs(payload: Record<string, unknown>): number | null {
  if (Number.isInteger(payload.duration_ms) && (payload.duration_ms as number) >= 0) {
    return payload.duration_ms as number
  }
  const started = integer(payload.started_at)
  const completed = integer(payload.completed_at)
  if (started !== null && completed !== null && completed >= started) {
    return (completed - started) * 1000
  }
  if (payload.type === 'turn_aborted') {
    return null
  }
  return null
}

function rememberModel(models: Map<string, string | null>, payload: Record<string, unknown>): void {
  const nativeTurnId = text(payload.turn_id)
  const model = payload.model
  if (nativeTurnId === null || typeof model !== 'string' || !/^[A-Za-z0-9._-]{1,40}$/.test(model)) {
    return
  }
  const previous = models.get(nativeTurnId)
  models.set(nativeTurnId, previous === undefined || previous === model ? model : null)
}

function iso(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    return null
  }
  return new Date(value).toISOString()
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
