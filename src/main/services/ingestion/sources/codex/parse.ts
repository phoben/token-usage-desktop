import { createHash } from 'node:crypto'
import type { CanonicalEvent } from '../../../usage/event'
import { known } from '../../../usage/metric'

const toolId = 'codex'

export type CodexParseResult = {
  readonly events: readonly CanonicalEvent[]
  readonly contextFills: number
  readonly mirroredTokenCounts: number
  readonly gaps: number
}

type UsageNumbers = {
  readonly input: number
  readonly cached: number
  readonly cacheWrite: number
  readonly output: number
  readonly reasoning: number
  readonly total: number
}

type RecordDraft = {
  readonly responseId: string
  readonly occurredAt: string
  readonly turnId: string | null
  readonly usage: UsageNumbers
  revision: number
}

export function parseCodexRollout(jsonl: string, sourceId: string): CodexParseResult {
  const parser = createCodexLineParser(sourceId)
  for (const line of jsonl.split('\n')) {
    parser.push(line)
  }
  return parser.finish()
}

export function createCodexLineParser(sourceId: string): {
  push(line: string): void
  finish(): CodexParseResult
} {
  const models = new Map<string, string | null>()
  const records: RecordDraft[] = []
  const recordIndex = new Map<string, number>()
  const pendingCounts: { usage: UsageNumbers; ordinal: string | null; occurredAt: string | null }[] = []
  const fingerprints = new Map<string, number>()
  let contextFills = 0
  let mirroredTokenCounts = 0
  let gaps = 0
  let sawRecord = false

  return {
    push(line: string) {
      consume(line)
    },
    finish() {
      if (sawRecord) {
        for (const count of pendingCounts) {
          if ((fingerprints.get(usageFingerprint(count.usage)) ?? 0) >= 1) {
            mirroredTokenCounts += 1
          } else {
            gaps += 1
          }
        }
        return {
          events: records.map((record) => recordEvent(sourceId, record, models)),
          contextFills,
          mirroredTokenCounts,
          gaps,
        }
      }

      const legacy: CanonicalEvent[] = []
      const legacyIndex = new Map<string, number>()
      for (const count of pendingCounts) {
        if (count.ordinal === null || count.occurredAt === null) {
          gaps += 1
          continue
        }
        const key = digest('legacy-token-count', `${count.ordinal}\0${count.occurredAt}`)
        const existing = legacyIndex.get(key)
        const revision = existing === undefined ? 1 : (legacy[existing]?.revision ?? 1) + 1
        const event = legacyEvent(sourceId, key, count.occurredAt, count.usage, revision)
        if (existing === undefined) {
          legacyIndex.set(key, legacy.length)
          legacy.push(event)
        } else {
          legacy[existing] = event
        }
      }
      return { events: legacy, contextFills, mirroredTokenCounts, gaps }
    },
  }

  function consume(line: string): void {
    if (line.trim().length === 0) {
      return
    }
    let row: unknown
    try {
      row = JSON.parse(line) as unknown
    } catch {
      if (line.includes('token_usage_record') || line.includes('token_count')) {
        gaps += 1
      }
      return
    }
    if (!isRecord(row)) {
      return
    }
    const occurredAt = typeof row.timestamp === 'string' && !Number.isNaN(Date.parse(row.timestamp)) ? row.timestamp : null
    if (row.type === 'turn_context' && isRecord(row.payload)) {
      rememberModel(models, row.payload)
      return
    }
    if (row.type === 'token_usage_record' && isRecord(row.payload)) {
      sawRecord = true
      const usage = readUsage(row.payload.usage)
      const responseId = typeof row.payload.response_id === 'string' && row.payload.response_id.length > 0 ? row.payload.response_id : null
      if (usage === null || responseId === null || occurredAt === null) {
        gaps += 1
        return
      }
      const fingerprint = usageFingerprint(usage)
      fingerprints.set(fingerprint, (fingerprints.get(fingerprint) ?? 0) + 1)
      const existing = recordIndex.get(responseId)
      if (existing === undefined) {
        recordIndex.set(responseId, records.length)
        records.push({
          responseId,
          occurredAt,
          turnId: typeof row.payload.turn_id === 'string' ? row.payload.turn_id : null,
          usage,
          revision: 1,
        })
      } else {
        const prior = records[existing]
        if (prior !== undefined) {
          records[existing] = {
            responseId,
            occurredAt,
            turnId: typeof row.payload.turn_id === 'string' ? row.payload.turn_id : prior.turnId,
            usage,
            revision: prior.revision + 1,
          }
        }
      }
      return
    }
    const payload = isRecord(row.payload) ? row.payload : null
    if (payload?.type !== 'token_count' || !isRecord(payload.info)) {
      return
    }
    const usage = readUsage(payload.info.last_token_usage)
    if (usage === null) {
      gaps += 1
      return
    }
    if (isContextFill(usage)) {
      contextFills += 1
      return
    }
    const ordinal = typeof row.ordinal === 'number' && Number.isInteger(row.ordinal) ? String(row.ordinal) : null
    pendingCounts.push({ usage, ordinal, occurredAt })
  }
}

export function digest(kind: string, value: string): string {
  return createHash('sha256').update(kind).update('\0').update(value).digest('hex')
}

function recordEvent(sourceId: string, record: RecordDraft, models: ReadonlyMap<string, string | null>): CanonicalEvent {
  const model = record.turnId === null ? null : (models.get(record.turnId) ?? null)
  return {
    toolId,
    sourceId,
    eventKey: digest('response', record.responseId),
    occurredAt: record.occurredAt,
    model: model !== null && model.length > 0 ? model : null,
    revision: record.revision,
    usage: components(record.usage),
  }
}

function legacyEvent(sourceId: string, eventKey: string, occurredAt: string, usage: UsageNumbers, revision: number): CanonicalEvent {
  return {
    toolId,
    sourceId,
    eventKey,
    occurredAt,
    model: null,
    revision,
    usage: components(usage),
  }
}

function components(usage: UsageNumbers): CanonicalEvent['usage'] {
  return {
    uncachedInput: known(usage.input - usage.cached),
    cacheRead: known(usage.cached),
    cacheWrite: known(usage.cacheWrite),
    output: known(usage.output),
  }
}

function rememberModel(models: Map<string, string | null>, payload: Record<string, unknown>): void {
  const turnId = payload.turn_id
  const model = payload.model
  if (typeof turnId !== 'string' || typeof model !== 'string' || !/^[A-Za-z0-9._-]{1,40}$/.test(model)) {
    return
  }
  const previous = models.get(turnId)
  models.set(turnId, previous === undefined || previous === model ? model : null)
}

function readUsage(value: unknown): UsageNumbers | null {
  if (!isRecord(value)) {
    return null
  }
  const input = integer(value.input_tokens)
  const cached = integer(value.cached_input_tokens)
  const output = integer(value.output_tokens)
  const total = integer(value.total_tokens)
  if (input === null || cached === null || output === null || total === null || cached > input) {
    return null
  }
  const cacheWrite = integer(value.cache_write_input_tokens) ?? 0
  const reasoning = integer(value.reasoning_output_tokens) ?? 0
  return { input, cached, cacheWrite, output, reasoning, total }
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function isContextFill(usage: UsageNumbers): boolean {
  return usage.input === 0 && usage.cached === 0 && usage.cacheWrite === 0 && usage.output === 0 && usage.reasoning === 0 && usage.total > 0
}

function usageFingerprint(usage: UsageNumbers): string {
  return [usage.input, usage.cached, usage.cacheWrite, usage.output, usage.reasoning, usage.total].join(',')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
