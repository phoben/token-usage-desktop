import { homedir } from 'node:os'
import path from 'node:path'

/** `~/.cursor`（可用 `TOKEN_USAGE_CURSOR_DOT_HOME` 覆盖；与 Roaming `TOKEN_USAGE_CURSOR_HOME` 不同） */
export function cursorDotHome(): string {
  const override = process.env.TOKEN_USAGE_CURSOR_DOT_HOME
  if (override !== undefined && override.length > 0) {
    return override
  }
  return path.join(homedir(), '.cursor')
}

export function cursorAcpSessionsRoot(dotHome: string): string {
  return path.join(dotHome, 'acp-sessions')
}

export function cursorChatsRoot(dotHome: string): string {
  return path.join(dotHome, 'chats')
}