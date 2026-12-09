import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { forEachLine } from '../../read-lines'
import type { Discovery, EventEvidence, ListedSessionFile, ParsedSessionFile, SourceAdapter } from '../../types'
import { resolveSessionStamp } from '../../../usage/session-identity'
import { createGrokDurationParser } from './duration'
import { grokEventsFromTurns, grokTurnsFromLine, type GrokParsedTurn } from './parse'
import { grokSessionStamp, grokWorkspaceEvidence, readGrokSessionMeta } from './session-meta'

const sourceId = 'grok-sessions'
const updatesName = 'updates.jsonl'

export const grokDescriptor = {
  toolId: 'grok',
  displayName: 'Grok Build',
  iconKey: 'grok',
  platforms: ['win32'],
  durationCapability: 'recorded-turn',
  accountingNote: 'Token 与耗时均取自本地 updates.jsonl 的 turn_completed 整轮事件（忽略会话累计快照）。',
} as const

export function createGrokAdapter(grokSessionsHome: string): SourceAdapter {
  return {
    descriptor: grokDescriptor,
    discover() {
      const status = scanHome(grokSessionsHome)
      if (status === 'missing') {
        return [discovery('not-found', null, '没有找到 Grok 会话目录')]
      }
      if (status === 'denied') {
        return [discovery('denied', null, 'Grok 会话目录不能读取')]
      }
      return [discovery('readable', null, '')]
    },
    readBatch() {
      return { events: [], cursor: null, done: true }
    },
    listSessionFiles(): ListedSessionFile[] {
      return listGrokUpdateFiles(grokSessionsHome)
    },
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      const meta = readGrokSessionMeta(filePath)
      const evidenceBase = grokWorkspaceEvidence(meta)
      const durationParser = createGrokDurationParser(sourceId)
      const turns: GrokParsedTurn[] = []
      await forEachLine(filePath, (line) => {
        durationParser.push(line)
        const rowTurns = grokTurnsFromLine(line)
        if (rowTurns === 'gap') {
          return
        }
        turns.push(...rowTurns)
      })
      const events = grokEventsFromTurns(turns, sourceId)
      const session = resolveSessionStamp(
        'grok',
        filePath,
        grokSessionStamp(meta, events[0]?.occurredAt ?? null),
        events[0]?.occurredAt ?? null,
        meta?.title ?? null,
      )
      const evidence: EventEvidence[] =
        evidenceBase === null
          ? []
          : events.map((event) => ({
              toolId: event.toolId,
              sourceId: event.sourceId,
              eventKey: event.eventKey,
              evidence: evidenceBase,
            }))
      return {
        events,
        evidence,
        durations: durationParser.finish(session?.sessionKey ?? null),
        session,
      }
    },
  }
}

function discovery(readability: Discovery['readability'], version: string | null, diagnostic: string): Discovery {
  return { sourceId, readability, version, diagnostic }
}

function scanHome(home: string): 'missing' | 'denied' | 'ready' {
  try {
    const info = statSync(home)
    if (!info.isDirectory()) {
      return 'missing'
    }
    return 'ready'
  } catch (error) {
    if (isMissing(error)) {
      return 'missing'
    }
    return 'denied'
  }
}

export function listGrokUpdateFiles(home: string): ListedSessionFile[] {
  const files: ListedSessionFile[] = []
  function walk(dir: string, depth: number): void {
    if (depth > 4) {
      return
    }
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return
    }
    for (const name of names) {
      const child = path.join(dir, name)
      let info: ReturnType<typeof statSync>
      try {
        info = statSync(child)
      } catch {
        continue
      }
      if (info.isDirectory()) {
        walk(child, depth + 1)
        continue
      }
      if (name === updatesName && info.isFile() && info.size > 0) {
        files.push({ path: child, size: info.size, mtimeMs: Math.round(info.mtimeMs) })
      }
    }
  }
  walk(home, 0)
  return files
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}