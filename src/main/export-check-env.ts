import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { app } from 'electron'

export const exportCheckRoot = mkdtempSync(path.join(tmpdir(), 'ledger-export-'))
app.setPath('userData', exportCheckRoot)
