import type { CanonicalTurnDuration } from '../../../usage/turn-duration'
import { turnKey } from '../../../usage/turn-duration'
import { known, unknownMetric } from '../../../usage/metric'
import { sessionKey } from '../../../usage/session-identity'

const toolId = 'claude-code'

export function createClaudeDurationParser(sourceId: string): {
  push(line: string): void
  finish(options: { readonly hasUsageEvents: boolean; readonly fallbackEndedAt: string | null }): CanonicalTurnDuration[]
} {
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
      if (typeof row.sessionId === 'string' && row.sessionId.trim().length > 0) {
        sessionNativeId = row.sessionId.trim()
      }
      if (row.type !== 'system' || row.subtype !== 'turn_duration') {
        return
      }
      const occurredAt = iso(row.timestamp)
      const nativeId = text(row.uuid)
      const durationMs = integer(row.durationMs)
      if (nativeId === null || occurredAt === null || durationMs === null) {
        return
      }
      const key = turnKey(toolId, nativeId)
      const existing = drafts.get(key)
      drafts.set(key, {
        turnKey: key,
        endedAt: occurredAt,
        durationMs,
        revision: existing === undefined ? 1 : existing.revision + 1,
      })
    },
    finish(options) {
      const resolved = sessionNativeId === null ? null : sessionKey(toolId, sessionNativeId)
      if (resolved === null || resolved.length === 0) {
        return []
      }
      const records = [...drafts.values()].map((draft) => ({
        toolId,
        sourceId,
        turnKey: draft.turnKey,
        sessionKey: resolved,
        endedAt: draft.endedAt,
        model: null,
        revision: draft.revision,
        duration: known(draft.durationMs),
      }))
      if (options.hasUsageEvents && records.length === 0 && options.fallbackEndedAt !== null) {
        records.push({
          toolId,
          sourceId,
          turnKey: turnKey(toolId, `${resolved}\u0000session-missing-duration`),
          sessionKey: resolved,
          endedAt: options.fallbackEndedAt,
          model: null,
          revision: 1,
          duration: unknownMetric,
        })
      }
      return records
    },
  }
}

type Draft = {
  readonly turnKey: string
  readonly endedAt: string
  readonly durationMs: number
  revision: number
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
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
