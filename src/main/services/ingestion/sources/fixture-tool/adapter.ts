import type { CanonicalEvent } from '../../../usage/event'
import { known, unknownMetric, unsupportedMetric } from '../../../usage/metric'
import type { SourceAdapter } from '../../types'

const readableSourceId = 'fixture-readable'
const blockedSourceId = 'fixture-blocked'

const todayEvent: CanonicalEvent = {
  toolId: 'fixture-tool',
  sourceId: readableSourceId,
  eventKey: 'fixture-today',
  occurredAt: '2026-12-03T01:00:00.000Z',
  model: 'fixture-model',
  revision: 1,
  usage: {
    uncachedInput: known(5),
    cacheRead: known(1),
    cacheWrite: unsupportedMetric,
    output: known(2),
  },
}

const historyEvent: CanonicalEvent = {
  toolId: 'fixture-tool',
  sourceId: readableSourceId,
  eventKey: 'fixture-history',
  occurredAt: '2026-12-02T01:00:00.000Z',
  model: null,
  revision: 1,
  usage: {
    uncachedInput: known(3),
    cacheRead: unknownMetric,
    cacheWrite: unsupportedMetric,
    output: known(1),
  },
}

export const fixtureToolAdapter: SourceAdapter = {
  descriptor: {
    toolId: 'fixture-tool',
    displayName: 'Fixture Tool',
    iconKey: 'fixture-tool',
    platforms: ['win32'],
    durationCapability: 'unsupported',
  },
  discover() {
    return [
      {
        sourceId: readableSourceId,
        readability: 'readable',
        version: '1',
        diagnostic: '',
      },
      {
        sourceId: blockedSourceId,
        readability: 'unsupported',
        version: null,
        diagnostic: '格式不支持',
      },
    ]
  },
  readBatch(sourceId) {
    if (sourceId !== readableSourceId) {
      return { events: [], cursor: null, done: true }
    }
    return { events: [todayEvent, historyEvent], cursor: null, done: true }
  },
}
