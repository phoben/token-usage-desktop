import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app } from 'electron'

export const representativeFileCount = 226

const root = mkdtempSync(path.join(tmpdir(), 'ledger-refresh-'))
export const refreshCodexHome = mkdtempSync(path.join(tmpdir(), 'codex-refresh-'))

mkdirSync(path.join(refreshCodexHome, 'sessions'))
process.env.TOKEN_USAGE_CODEX_HOME = refreshCodexHome
app.setPath('userData', root)
