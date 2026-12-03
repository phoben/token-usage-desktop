import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app } from 'electron'

export const lifecycleCodexHome = mkdtempSync(path.join(tmpdir(), 'codex-lifecycle-'))
mkdirSync(path.join(lifecycleCodexHome, 'sessions'))
process.env.TOKEN_USAGE_CODEX_HOME = lifecycleCodexHome
app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'ledger-lifecycle-')))
