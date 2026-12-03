import type { CanonicalEvent } from './event'
import { known, unsupportedMetric } from './metric'

export const codexEvent: CanonicalEvent = {
  toolId: 'codex',
  sourceId: 'codex-local',
  eventKey: 'codex-response-1',
  occurredAt: '2026-12-03T02:00:00.000Z',
  model: 'gpt-5',
  revision: 1,
  usage: {
    uncachedInput: known(20),
    cacheRead: known(80),
    cacheWrite: unsupportedMetric,
    output: known(10),
  },
}

export const claudeDraft: CanonicalEvent = {
  toolId: 'claude-code',
  sourceId: 'claude-local',
  eventKey: 'claude-request-1',
  occurredAt: '2026-12-03T03:00:00.000Z',
  model: 'claude-sonnet',
  revision: 1,
  usage: {
    uncachedInput: known(10),
    cacheRead: known(70),
    cacheWrite: known(20),
    output: known(2),
  },
}

export const claudeFinal: CanonicalEvent = {
  ...claudeDraft,
  revision: 2,
  usage: {
    ...claudeDraft.usage,
    output: known(9),
  },
}
