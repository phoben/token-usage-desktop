import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app } from 'electron'

export const uiCheckRoot = mkdtempSync(path.join(tmpdir(), 'ledger-ui-'))
app.setPath('userData', uiCheckRoot)
