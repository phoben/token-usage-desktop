import { homedir } from 'node:os'
import path from 'node:path'
import type { SourceAdapter } from './types'
import { createAntigravityAdapter } from './sources/antigravity/adapter'
import { resolveAntigravityRoots } from './sources/antigravity/paths'
import { createClaudeAdapter } from './sources/claude/adapter'
import { createCodexAdapter } from './sources/codex/adapter'
import { finalizeProductionAdapters } from './production-allowlist'
// import { createCursorAdapter } from './sources/cursor/adapter'
import { createGrokAdapter } from './sources/grok/adapter'

function codexHome(): string {
  const override = process.env.TOKEN_USAGE_CODEX_HOME
  if (override !== undefined && override.length > 0) {
    return override
  }
  return path.join(homedir(), '.codex')
}

function claudeHome(): string {
  const override = process.env.TOKEN_USAGE_CLAUDE_HOME
  if (override !== undefined && override.length > 0) {
    return override
  }
  return path.join(homedir(), '.claude')
}

function grokSessionsHome(): string {
  const override = process.env.TOKEN_USAGE_GROK_HOME
  if (override !== undefined && override.length > 0) {
    return override
  }
  return path.join(homedir(), '.grok', 'sessions')
}

function antigravityRoots() {
  return resolveAntigravityRoots(process.env.TOKEN_USAGE_ANTIGRAVITY_HOME)
}

// function cursorUserData(): string {
//   const override = process.env.TOKEN_USAGE_CURSOR_HOME
//   if (override !== undefined && override.length > 0) {
//     return override
//   }
//   return path.join(homedir(), 'AppData', 'Roaming', 'Cursor')
// }

export const productionAdapters: readonly SourceAdapter[] = finalizeProductionAdapters([
  createCodexAdapter(codexHome()),
  createClaudeAdapter(claudeHome()),
  createGrokAdapter(grokSessionsHome()),
  createAntigravityAdapter(antigravityRoots()),
  // Cursor：本地 CLI/IDE 暂无稳定逐轮 billing 用量落盘（2025-12 调研）。实现保留于 sources/cursor/，满足 §2.1 后再准入并取消注释。
  // createCursorAdapter(cursorUserData()),
])
