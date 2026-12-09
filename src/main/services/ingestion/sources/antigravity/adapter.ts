import { forEachLine } from '../../read-lines'
import type { Discovery, EventEvidence, ListedSessionFile, ParsedSessionFile, SourceAdapter } from '../../types'
import { resolveSessionStamp, sessionKey } from '../../../usage/session-identity'
import { extractAntigravityTurnDurations } from './duration'
import { antigravityWorkspaceEvidence } from './identity'
import { readAntigravityDbSnapshot } from './meta-db'
import { antigravitySourceId, createAntigravityLineParser } from './parse'
import {
  conversationContextFromTranscriptPath,
  listAntigravityTranscriptFiles,
  probeAntigravityRoots,
  type AntigravityRootSpec,
} from './paths'

export const antigravityDescriptor = {
  toolId: 'antigravity',
  displayName: 'Antigravity',
  iconKey: 'antigravity',
  platforms: ['win32'],
  durationCapability: 'recorded-turn',
  accountingNote:
    'Token 取自本地 transcript.jsonl（含独立 CLI、Orca 托管及桌面端）；缓存写入未记录记为不适用；耗时按会话步级起止时间差推算，可能包含审批等待或中断时间。',
} as const

export function createAntigravityAdapter(roots: readonly AntigravityRootSpec[]): SourceAdapter {
  return {
    descriptor: antigravityDescriptor,
    discover(): readonly Discovery[] {
      const status = probeAntigravityRoots(roots)
      if (status === 'not-found') {
        return [discovery('not-found', null, '没有找到 Antigravity 会话目录')]
      }
      if (status === 'denied') {
        return [discovery('denied', null, 'Antigravity 会话目录不能读取')]
      }
      return [discovery('readable', null, '')]
    },
    readBatch() {
      return { events: [], cursor: null, done: true }
    },
    listSessionFiles(): ListedSessionFile[] {
      return listAntigravityTranscriptFiles(roots)
    },
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      const { conversationId, companionDbPath } = conversationContextFromTranscriptPath(filePath)
      const parser = createAntigravityLineParser(conversationId, antigravitySourceId)
      await forEachLine(filePath, (line) => {
        parser.push(line)
      })
      const parsed = parser.finish()
      const dbSnapshot = companionDbPath === null ? null : readAntigravityDbSnapshot(companionDbPath)
      const evidenceBase = antigravityWorkspaceEvidence(dbSnapshot?.workspace ?? null)
      const fallbackStartedAt = parsed.events[0]?.occurredAt ?? null
      const startedAt = parsed.firstTimestamp ?? fallbackStartedAt ?? ''
      const session = resolveSessionStamp(
        'antigravity',
        filePath,
        {
          sessionKey: sessionKey('antigravity', conversationId),
          startedAt,
          title: '',
        },
        fallbackStartedAt,
        parsed.firstUserTitle,
      )
      const durations = extractAntigravityTurnDurations({
        conversationId,
        sessionKey: session?.sessionKey ?? null,
        sourceId: antigravitySourceId,
        stepTimings: dbSnapshot?.stepTimings ?? [],
        stepModels: parsed.stepModels,
        usageStepIndices: parsed.usageStepIndices,
        fallbackEndedAt: fallbackStartedAt,
      })
      const evidence: EventEvidence[] =
        evidenceBase === null
          ? []
          : parsed.events.map((event) => ({
              toolId: event.toolId,
              sourceId: event.sourceId,
              eventKey: event.eventKey,
              evidence: evidenceBase,
            }))
      return {
        events: parsed.events,
        evidence,
        durations,
        session,
      }
    },
  }
}

function discovery(readability: Discovery['readability'], version: string | null, diagnostic: string): Discovery {
  return { sourceId: antigravitySourceId, readability, version, diagnostic }
}
