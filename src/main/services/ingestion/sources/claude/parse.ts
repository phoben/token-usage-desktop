import { createHash } from 'node:crypto'
import type { CanonicalEvent } from '../../../usage/event'
import { known, unsupportedMetric, type Metric } from '../../../usage/metric'

const toolId = 'claude-code'

export type ClaudeParseResult = {
  readonly events: readonly CanonicalEvent[]
  readonly ignoredRollups: number
  readonly gaps: number
}

type Draft = {
  readonly eventKey: string
  readonly occurredAt: string
  readonly model: string | null
  readonly revision: number
  readonly usage: CanonicalEvent['usage']
}

export function parseClaudeTranscript(jsonl: string, sourceId: string): ClaudeParseResult {
  const parser = createClaudeLineParser(sourceId)
  for (const line of jsonl.split('\n')) {
    parser.push(line)
  }
  return parser.finish()
}

export function createClaudeLineParser(sourceId: string): {
  push(line: string): void
  finish(): ClaudeParseResult
} {
  const drafts = new Map<string, Draft>()
  let ignoredRollups = 0
  let gaps = 0
  return {
    push(line: string) {
      if (line.trim().length === 0) {
        return
      }
      let row: unknown
      try {
        row = JSON.parse(line) as unknown
      } catch {
        if (line.includes('"usage"')) {
          gaps += 1
        }
        return
      }
      if (!isRecord(row)) {
        return
      }
      if (row.type === 'result') {
        ignoredRollups += 1
        return
      }
      if (row.type !== 'assistant' || !isRecord(row.message)) {
        return
      }
      const usage = readUsage(row.message.usage)
      const messageId = typeof row.message.id === 'string' ? row.message.id : ''
      const occurredAt = typeof row.timestamp === 'string' && !Number.isNaN(Date.parse(row.timestamp)) ? row.timestamp : null
      if (usage === null || messageId.length === 0 || occurredAt === null) {
        if (row.message.usage !== undefined) {
          gaps += 1
        }
        return
      }
      const eventKey = digest(messageId)
      const existing = drafts.get(eventKey)
      drafts.set(eventKey, {
        eventKey,
        occurredAt,
        model: readModel(row.message.model),
        revision: existing === undefined ? 1 : existing.revision + 1,
        usage,
      })
    },
    finish() {
      return {
        events: [...drafts.values()].map((draft) => ({
          toolId,
          sourceId,
          eventKey: draft.eventKey,
          occurredAt: draft.occurredAt,
          model: draft.model,
          revision: draft.revision,
          usage: draft.usage,
        })),
        ignoredRollups,
        gaps,
      }
    },
  }
}

export function digest(messageId: string): string {
  return createHash('sha256').update('claude-message').update('\0').update(messageId).digest('hex')
}

function readUsage(value: unknown): CanonicalEvent['usage'] | null {
  if (!isRecord(value)) {
    return null
  }
  const input = integer(value.input_tokens)
  const output = integer(value.output_tokens)
  const cacheRead = optionalInteger(value.cache_read_input_tokens)
  const cacheWrite = optionalInteger(value.cache_creation_input_tokens)
  if (input === null || output === null || cacheRead === 'invalid' || cacheWrite === 'invalid') {
    return null
  }
  return {
    uncachedInput: known(input),
    cacheRead: metricOrUnsupported(cacheRead),
    cacheWrite: metricOrUnsupported(cacheWrite),
    output: known(output),
  }
}

function metricOrUnsupported(value: number | 'missing'): Metric {
  return value === 'missing' ? unsupportedMetric : known(value)
}

function optionalInteger(value: unknown): number | 'missing' | 'invalid' {
  if (value === undefined) {
    return 'missing'
  }
  return integer(value) ?? 'invalid'
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function readModel(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
