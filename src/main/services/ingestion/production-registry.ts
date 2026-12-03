import { homedir } from 'node:os'
import path from 'node:path'
import type { SourceAdapter } from './types'
import { createCodexAdapter } from './sources/codex/adapter'

export const productionAdapters: readonly SourceAdapter[] = [createCodexAdapter(path.join(homedir(), '.codex'))]
