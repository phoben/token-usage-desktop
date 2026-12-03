import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app } from 'electron'

export const claudeRefreshHome = mkdtempSync(path.join(tmpdir(), 'claude-window-'))
const codexHome = mkdtempSync(path.join(tmpdir(), 'codex-window-empty-'))

mkdirSync(path.join(claudeRefreshHome, 'projects'))
mkdirSync(path.join(codexHome, 'sessions'))
process.env.TOKEN_USAGE_CLAUDE_HOME = claudeRefreshHome
process.env.TOKEN_USAGE_CODEX_HOME = codexHome
app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'ledger-claude-window-')))
