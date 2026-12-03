import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app } from 'electron'

export const representativeFileCount = 226

const root = mkdtempSync(path.join(tmpdir(), 'ledger-refresh-'))
export const refreshCodexHome = mkdtempSync(path.join(tmpdir(), 'codex-refresh-'))
export const refreshClaudeHome = mkdtempSync(path.join(tmpdir(), 'claude-refresh-'))

mkdirSync(path.join(refreshCodexHome, 'sessions'))
mkdirSync(path.join(refreshClaudeHome, 'projects'))
process.env.TOKEN_USAGE_CODEX_HOME = refreshCodexHome
process.env.TOKEN_USAGE_CLAUDE_HOME = refreshClaudeHome
app.setPath('userData', root)
