import { statSync } from 'node:fs'
import path from 'node:path'
import type { Discovery, EventEvidence, ListedSessionFile, ParsedSessionFile, SourceAdapter } from '../../types'
import { listAgentStoreFiles, parseCursorAgentStore } from './agent-store'
import { cursorAcpSessionsRoot, cursorChatsRoot, cursorDotHome } from './paths'
import { cursorSourceId, parseCursorStateVscdb } from './vscdb'

export const cursorDescriptor = {
  toolId: 'cursor',
  displayName: 'Cursor',
  iconKey: 'cursor',
  platforms: ['win32'],
  durationCapability: 'unsupported',
} as const

export function cursorStateDbPath(cursorUserData: string): string {
  return path.join(cursorUserData, 'User', 'globalStorage', 'state.vscdb')
}

export function createCursorAdapter(cursorUserData: string): SourceAdapter {
  const stateDb = cursorStateDbPath(cursorUserData)
  const dotHome = cursorDotHome()
  return {
    descriptor: cursorDescriptor,
    discover() {
      const agentStores = listAgentStoreFiles(cursorAcpSessionsRoot(dotHome), cursorChatsRoot(dotHome))
      let hasVscdb = false
      try {
        const info = statSync(stateDb)
        hasVscdb = info.isFile()
      } catch (error) {
        if (!isMissing(error)) {
          return [discovery('denied', null, 'Cursor 本地状态库不能读取')]
        }
      }
      const hasAgentStore = agentStores.length > 0
      if (!hasVscdb && !hasAgentStore) {
        return [discovery('not-found', null, '没有找到 Cursor IDE 状态库或 CLI 会话存储')]
      }
      const notes: string[] = []
      if (hasVscdb) {
        notes.push('IDE 气泡用量')
      }
      if (hasAgentStore) {
        notes.push('CLI/ACP 会话：仅在模型上下文 JSON 写入 usage 时入账（多数版本不落盘）')
      }
      return [discovery('readable', null, notes.join('；'))]
    },
    readBatch() {
      return { events: [], cursor: null, done: true }
    },
    listSessionFiles(): ListedSessionFile[] {
      const files: ListedSessionFile[] = []
      try {
        const info = statSync(stateDb)
        if (info.isFile() && info.size > 0) {
          files.push({ path: stateDb, size: info.size, mtimeMs: Math.round(info.mtimeMs) })
        }
      } catch {
        // ignore
      }
      files.push(...listAgentStoreFiles(cursorAcpSessionsRoot(dotHome), cursorChatsRoot(dotHome)))
      return files
    },
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      if (filePath.endsWith(`${path.sep}store.db`) && !filePath.includes(`${path.sep}globalStorage${path.sep}`)) {
        const parsed = parseCursorAgentStore(filePath)
        const session = parsed.session
        const evidence: EventEvidence[] = parsed.events.map((event, index) => ({
          toolId: event.toolId,
          sourceId: event.sourceId,
          eventKey: event.eventKey,
          evidence: parsed.evidence[index] ?? parsed.evidence[0]!,
        }))
        return { events: parsed.events, evidence, session }
      }
      const parsed = parseCursorStateVscdb(filePath)
      const evidence: EventEvidence[] = parsed.events.map((event, index) => ({
        toolId: event.toolId,
        sourceId: event.sourceId,
        eventKey: event.eventKey,
        evidence: parsed.evidence[index] ?? parsed.evidence[0]!,
      }))
      const session = parsed.sessions.length === 1 ? parsed.sessions[0]! : null
      return {
        events: parsed.events,
        evidence,
        session,
      }
    },
  }
}

function discovery(readability: Discovery['readability'], version: string | null, diagnostic: string): Discovery {
  return { sourceId: cursorSourceId, readability, version, diagnostic }
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}