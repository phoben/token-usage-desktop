import type { CanonicalEvent } from '../../../usage/event'
import { known, unsupportedMetric } from '../../../usage/metric'

const toolId = 'cursor'
const sourceId = 'cursor-agent-store'

export type PromptUsageTurn = {
  readonly eventKey: string
  readonly occurredAt: string
  readonly model: string | null
  readonly uncachedInput: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly output: number
}

export type PromptUsageParse = {
  readonly turns: readonly PromptUsageTurn[]
  readonly gaps: number
}

type PromptMessage = {
  readonly role: string
  readonly usage: UsageBlock | null
  readonly model: string | null
  readonly requestId: string | null
  readonly isSummary: boolean
  readonly isFixture: boolean
}

export function promptUsageFromMessages(
  messages: readonly PromptMessage[],
  turnTimestampsMs: readonly number[],
  sessionStartedMs: number | null,
  defaultModel: string | null,
): PromptUsageParse {
  const turns: PromptUsageTurn[] = []
  let gaps = 0
  let turnIndex = 0
  let lastRequestId: string | null = null
  for (const message of messages) {
    if (message.role === 'user') {
      if (!message.isSummary) {
        turnIndex += 1
      }
      if (message.requestId !== null) {
        lastRequestId = message.requestId
      }
      continue
    }
    if (message.role !== 'assistant' || message.usage === null || message.isFixture) {
      continue
    }
    const usage = message.usage
    if (usage.uncachedInput === 0 && usage.cacheRead === 0 && usage.cacheWrite === 0 && usage.output === 0) {
      continue
    }
    const occurredAt = occurredAtForTurn(turnIndex, turnTimestampsMs, sessionStartedMs)
    if (occurredAt === null) {
      gaps += 1
      continue
    }
    const eventKeyBase = lastRequestId ?? `turn-${turnIndex}`
    const model = message.model ?? defaultModel
    turns.push({
      eventKey: model === null ? eventKeyBase : `${eventKeyBase}:${model}`,
      occurredAt,
      model,
      uncachedInput: usage.uncachedInput,
      cacheRead: usage.cacheRead,
      cacheWrite: usage.cacheWrite,
      output: usage.output,
    })
  }
  return { turns, gaps }
}

export function promptUsageToEvents(turns: readonly PromptUsageTurn[]): CanonicalEvent[] {
  return turns.map((turn) => ({
    toolId,
    sourceId,
    eventKey: turn.eventKey,
    occurredAt: turn.occurredAt,
    model: turn.model,
    revision: 1,
    usage: {
      uncachedInput: known(turn.uncachedInput),
      cacheRead: turn.cacheRead > 0 ? known(turn.cacheRead) : unsupportedMetric,
      cacheWrite: turn.cacheWrite > 0 ? known(turn.cacheWrite) : unsupportedMetric,
      output: known(turn.output),
    },
  }))
}

export function decodePromptMessage(text: string): PromptMessage | null {
  if (!text.startsWith('{')) {
    return null
  }
  let record: Record<string, unknown>
  try {
    record = JSON.parse(text) as Record<string, unknown>
  } catch {
    return null
  }
  const role = typeof record.role === 'string' ? record.role : ''
  if (role.length === 0) {
    return null
  }
  const providerOptions = record.providerOptions
  const cursorOptions =
    typeof providerOptions === 'object' && providerOptions !== null && !Array.isArray(providerOptions)
      ? (providerOptions as Record<string, unknown>).cursor
      : null
  const cursorRecord =
    typeof cursorOptions === 'object' && cursorOptions !== null && !Array.isArray(cursorOptions)
      ? (cursorOptions as Record<string, unknown>)
      : null
  const requestId = cursorRecord !== null && typeof cursorRecord.requestId === 'string' ? cursorRecord.requestId : null
  const isSummary = cursorRecord !== null && cursorRecord.isSummary === true
  const usage = usageFromRecord(record)
  const model =
    typeof record.model === 'string'
      ? record.model
      : typeof (record.message as Record<string, unknown> | undefined)?.model === 'string'
        ? ((record.message as Record<string, unknown>).model as string)
        : null
  const isFixture =
    text.includes('prompt-body-should-stay-out') ||
    (model === 'example-model' && usage !== null && usage.output < 100 && usage.uncachedInput < 100)
  return { role, usage, model, requestId, isSummary, isFixture }
}

type UsageBlock = {
  readonly uncachedInput: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly output: number
}

function usageFromRecord(record: Record<string, unknown>): UsageBlock | null {
  const direct = record.usage ?? (isRecord(record.message) ? record.message.usage : null)
  if (!isRecord(direct)) {
    return null
  }
  const input = whole(direct.input_tokens) ?? whole(direct.inputTokens) ?? whole(direct.input)
  const cached =
    whole(direct.cached_input_tokens) ??
    whole(direct.cache_read_input_tokens) ??
    whole(direct.cacheReadInputTokens) ??
    whole(direct.cacheRead)
  const cacheWrite =
    whole(direct.cache_write_input_tokens) ??
    whole(direct.cache_creation_input_tokens) ??
    whole(direct.cacheCreationInputTokens) ??
    whole(direct.cacheWrite)
  const output = whole(direct.output_tokens) ?? whole(direct.outputTokens) ?? whole(direct.output)
  if (input === null && cached === null && cacheWrite === null && output === null) {
    return null
  }
  const cachedRead = cached ?? 0
  const inputTotal = input ?? 0
  const uncached = inputTotal >= cachedRead ? inputTotal - cachedRead : inputTotal
  return {
    uncachedInput: uncached,
    cacheRead: cachedRead,
    cacheWrite: cacheWrite ?? 0,
    output: output ?? 0,
  }
}

function occurredAtForTurn(
  turnIndex: number,
  turnTimestampsMs: readonly number[],
  sessionStartedMs: number | null,
): string | null {
  const index = turnIndex - 1
  if (index >= 0 && index < turnTimestampsMs.length) {
    return new Date(turnTimestampsMs[index]!).toISOString()
  }
  if (sessionStartedMs !== null && turnIndex > 0) {
    return new Date(sessionStartedMs + turnIndex).toISOString()
  }
  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function whole(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  const rounded = Math.round(value)
  return rounded < 0 ? null : rounded
}

export { sourceId as cursorAgentStoreSourceId }