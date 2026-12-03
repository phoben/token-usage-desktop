import { homedir } from 'node:os'
import path from 'node:path'
import type { SourceAdapter } from './types'
import { createClaudeAdapter } from './sources/claude/adapter'
import { createCodexAdapter } from './sources/codex/adapter'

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

export const productionAdapters: readonly SourceAdapter[] = [
  createCodexAdapter(codexHome()),
  createClaudeAdapter(claudeHome()),
]
