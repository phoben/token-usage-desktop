import type { CanonicalTurnDuration } from '../../../usage/turn-duration'
import { known } from '../../../usage/metric'
import { grokTurnsFromLine } from './parse'

type Draft = {
  readonly turnKey: string
  readonly endedAt: string
  readonly model: string
  readonly durationMs: number
}

export function createGrokDurationParser(sourceId: string): {
  push(line: string): void
  finish(sessionKeyValue: string | null): readonly CanonicalTurnDuration[]
} {
  const drafts: Draft[] = []
  return {
    push(line: string) {
      const turns = grokTurnsFromLine(line)
      if (turns === 'gap' || turns.length === 0) {
        return
      }
      for (const turn of turns) {
        if (turn.elapsedMs === null) {
          continue
        }
        drafts.push({
          turnKey: turn.eventKey,
          endedAt: turn.occurredAt,
          model: turn.model,
          durationMs: turn.elapsedMs,
        })
      }
    },
    finish(sessionKeyValue: string | null) {
      if (sessionKeyValue === null) {
        return []
      }
      return drafts.map((draft) => ({
        toolId: 'grok',
        sourceId,
        turnKey: draft.turnKey,
        sessionKey: sessionKeyValue,
        endedAt: draft.endedAt,
        model: draft.model,
        revision: 1,
        duration: known(draft.durationMs),
      }))
    },
  }
}