import { createHash } from 'node:crypto'
import type { CanonicalEvent } from '../../../usage/event'
import { known, unsupportedMetric, type Metric } from '../../../usage/metric'
import { titleFromMessageText } from '../../../usage/session-identity'

export const antigravityToolId = 'antigravity'
export const antigravitySourceId = 'antigravity-sessions'

export type AntigravityParseResult = {
  readonly events: readonly CanonicalEvent[]
  readonly stepModels: ReadonlyMap<number, string>
  readonly usageStepIndices: ReadonlySet<number>
  readonly firstUserTitle: string | null
  readonly firstTimestamp: string | null
  readonly gaps: number
}

type Draft = {
  readonly eventKey: string
  readonly occurredAt: string
  readonly model: string | null
  readonly revision: number
  readonly usage: CanonicalEvent['usage']
}

const modelPattern = /^[A-Za-z0-9._:/-]{1,80}$/

/**
 * 为单步生成稳定的幂等键，不保存原始会话 UUID。
 */
export function antigravityEventKey(conversationId: string, stepIndex: number): string {
  return createHash('sha256')
    .update('antigravity-step')
    .update('\0')
    .update(conversationId)
    .update('\0')
    .update(String(stepIndex))
    .digest('hex')
}

export function parseAntigravityTranscript(
  jsonl: string,
  conversationId: string,
  sourceId: string = antigravitySourceId,
): AntigravityParseResult {
  const parser = createAntigravityLineParser(conversationId, sourceId)
  for (const line of jsonl.split('\n')) {
    parser.push(line)
  }
  return parser.finish()
}

/**
 * 流式逐行解析 Antigravity transcript.jsonl。
 */
export function createAntigravityLineParser(
  conversationId: string,
  sourceId: string = antigravitySourceId,
): {
  push(line: string): void
  finish(): AntigravityParseResult
} {
  const drafts = new Map<string, Draft>()
  const stepModels = new Map<number, string>()
  const usageStepIndices = new Set<number>()
  let firstUserTitle: string | null = null
  let firstTimestamp: string | null = null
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
        if (line.includes('input_tokens') || line.includes('output_tokens')) {
          gaps += 1
        }
        return
      }
      if (!isRecord(row)) {
        return
      }
      const createdAt = isoTimestamp(row.created_at)
      if (createdAt !== null && (firstTimestamp === null || createdAt < firstTimestamp)) {
        firstTimestamp = createdAt
      }
      if (
        firstUserTitle === null &&
        row.source === 'USER_EXPLICIT' &&
        row.type === 'USER_INPUT' &&
        typeof row.content === 'string'
      ) {
        firstUserTitle = titleFromMessageText(row.content)
      }

      const hasUsageField = row.input_tokens !== undefined || row.output_tokens !== undefined
      if (!hasUsageField) {
        return
      }

      const stepIndex = nonNegativeInteger(row.step_index)
      const inputTokens = nonNegativeInteger(row.input_tokens)
      const outputTokens = nonNegativeInteger(row.output_tokens)
      const cacheRead = optionalMetric(row.cache_read_tokens)
      const cacheWrite = optionalMetric(row.cache_write_tokens ?? row.cache_creation_tokens)
      if (
        stepIndex === null ||
        createdAt === null ||
        inputTokens === null ||
        outputTokens === null ||
        cacheRead === 'invalid' ||
        cacheWrite === 'invalid'
      ) {
        gaps += 1
        return
      }

      const model = validModel(row.model)
      if (model !== null) {
        stepModels.set(stepIndex, model)
      }
      usageStepIndices.add(stepIndex)

      const eventKey = antigravityEventKey(conversationId, stepIndex)
      const existing = drafts.get(eventKey)
      drafts.set(eventKey, {
        eventKey,
        occurredAt: createdAt,
        model,
        revision: existing === undefined ? 1 : existing.revision + 1,
        usage: {
          uncachedInput: known(inputTokens),
          cacheRead,
          cacheWrite,
          output: known(outputTokens),
        },
      })
    },
    finish() {
      return {
        events: [...drafts.values()].map((draft) => ({
          toolId: antigravityToolId,
          sourceId,
          eventKey: draft.eventKey,
          occurredAt: draft.occurredAt,
          model: draft.model,
          revision: draft.revision,
          usage: draft.usage,
        })),
        stepModels,
        usageStepIndices,
        firstUserTitle,
        firstTimestamp,
        gaps,
      }
    },
  }
}

function optionalMetric(value: unknown): Metric | 'invalid' {
  if (value === undefined || value === null) {
    return unsupportedMetric
  }
  const count = nonNegativeInteger(value)
  return count === null ? 'invalid' : known(count)
}

function nonNegativeInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function isoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) {
    return null
  }
  return new Date(parsed).toISOString()
}

function validModel(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return modelPattern.test(trimmed) ? trimmed : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
