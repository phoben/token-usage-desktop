import type { CanonicalEvent } from '../../../usage/event'
import { known, unknownMetric, unsupportedMetric } from '../../../usage/metric'

const toolId = 'grok'

export type GrokTurnUsage = {
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly cachedReadTokens?: number
  readonly cacheCreationTokens?: number
}

export type GrokParsedTurn = {
  readonly eventKey: string
  readonly occurredAt: string
  readonly model: string
  readonly usage: GrokTurnUsage
  readonly sessionId: string
  readonly elapsedMs: number | null
}

export type GrokParseResult = {
  readonly turns: readonly GrokParsedTurn[]
  readonly gaps: number
}

export function parseGrokUpdatesJsonl(text: string): GrokParseResult {
  const turns: GrokParsedTurn[] = []
  let gaps = 0
  for (const line of text.split('\n')) {
    const rowTurns = grokTurnsFromLine(line)
    if (rowTurns === 'gap') {
      gaps += 1
      continue
    }
    turns.push(...rowTurns)
  }
  return { turns, gaps }
}

export function grokTurnsFromLine(line: string): readonly GrokParsedTurn[] | 'gap' {
  if (line.trim().length === 0) {
    return []
  }
  let row: unknown
  try {
    row = JSON.parse(line) as unknown
  } catch {
    return 'gap'
  }
  if (typeof row !== 'object' || row === null || Array.isArray(row)) {
    return 'gap'
  }
  const record = row as Record<string, unknown>
  const params = record.params
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    return []
  }
  const update = (params as Record<string, unknown>).update
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    return []
  }
  const updateRecord = update as Record<string, unknown>
  if (updateRecord.sessionUpdate !== 'turn_completed') {
    return []
  }
  const usage = updateRecord.usage
  if (typeof usage !== 'object' || usage === null || Array.isArray(usage)) {
    return 'gap'
  }
  const sessionId = text((params as Record<string, unknown>).sessionId) ?? text(updateRecord.sessionId) ?? 'unknown'
  const meta = record._meta
  const metaRecord = typeof meta === 'object' && meta !== null && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {}
  const eventId = text(metaRecord.eventId)
  const promptId = text(updateRecord.prompt_id)
  const occurredAt = isoFromAgentMs(metaRecord.agentTimestampMs) ?? isoFromTimestamp(record.timestamp)
  if (occurredAt === null) {
    return 'gap'
  }
  const elapsedMs = wholeNumber(updateRecord.elapsed_ms) ?? null
  const usageRecord = usage as Record<string, unknown>
  const modelUsage =
    typeof usageRecord.modelUsage === 'object' && usageRecord.modelUsage !== null && !Array.isArray(usageRecord.modelUsage)
      ? (usageRecord.modelUsage as Record<string, unknown>)
      : { grok: usageRecord }

  const turns: GrokParsedTurn[] = []
  for (const [model, modelStats] of Object.entries(modelUsage)) {
    if (typeof modelStats !== 'object' || modelStats === null || Array.isArray(modelStats)) {
      continue
    }
    const stats = modelStats as Record<string, unknown>
    turns.push({
      eventKey: stableEventKey(eventId, promptId, sessionId, model),
      occurredAt,
      model,
      usage: grokUsageFromStats(stats),
      sessionId,
      elapsedMs,
    })
  }
  return turns.length === 0 ? 'gap' : turns
}

export function grokEventsFromTurns(turns: readonly GrokParsedTurn[], sourceId: string): CanonicalEvent[] {
  return turns.map((turn) => grokEventFromTurn(turn, sourceId))
}

export function grokEventFromTurn(turn: GrokParsedTurn, sourceId: string): CanonicalEvent {
  const input = turn.usage.inputTokens
  const cachedRead = turn.usage.cachedReadTokens ?? 0
  const cacheWrite = turn.usage.cacheCreationTokens ?? 0
  const output = turn.usage.outputTokens
  let uncachedInput: ReturnType<typeof known> | typeof unknownMetric = unknownMetric
  if (input !== undefined) {
    uncachedInput = known(Math.max(0, input - cachedRead - cacheWrite))
  }
  return {
    toolId,
    sourceId,
    eventKey: turn.eventKey,
    occurredAt: turn.occurredAt,
    model: turn.model,
    revision: 1,
    usage: {
      uncachedInput,
      cacheRead: input !== undefined ? known(cachedRead) : unknownMetric,
      cacheWrite: input !== undefined ? known(cacheWrite) : unsupportedMetric,
      output: output !== undefined ? known(output) : unknownMetric,
    },
  }
}

function grokUsageFromStats(stats: Record<string, unknown>): GrokTurnUsage {
  const inputTokens = wholeNumber(stats.inputTokens)
  const outputTokens = wholeNumber(stats.outputTokens)
  const cachedReadTokens = wholeNumber(stats.cachedReadTokens)
  const cacheCreationTokens = wholeNumber(stats.cacheCreationTokens)
  return {
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(cachedReadTokens === undefined ? {} : { cachedReadTokens }),
    ...(cacheCreationTokens === undefined ? {} : { cacheCreationTokens }),
  }
}

function stableEventKey(eventId: string | null, promptId: string | null, sessionId: string, model: string): string {
  if (eventId !== null) {
    return `${eventId}:${model}`
  }
  if (promptId !== null) {
    return `${promptId}:${model}`
  }
  return `${sessionId}:${model}`
}

function isoFromAgentMs(value: unknown): string | null {
  const ms = wholeNumber(value)
  if (ms === undefined || ms < 1_000_000_000_000) {
    return null
  }
  return new Date(ms).toISOString()
}

function isoFromTimestamp(value: unknown): string | null {
  const n = wholeNumber(value)
  if (n !== undefined && n > 1_000_000_000_000) {
    return new Date(n).toISOString()
  }
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Date.parse(value)
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString()
    }
  }
  return null
}

function wholeNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined
  }
  const rounded = Math.round(value)
  return rounded < 0 ? undefined : rounded
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}