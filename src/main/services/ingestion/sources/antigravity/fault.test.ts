import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { statDay } from '../../../usage/aggregate'
import { createMemoryEventStore } from '../../../usage/memory-store'
import { buildWorkbookSnapshot } from '../../../usage/export-snapshot'
import { metricValue } from '../../../usage/metric'
import { readXlsxSheets } from '../../../usage/read-xlsx-cells'
import { buildUsageReport } from '../../../usage/report'
import { workbookBytes } from '../../../usage/write-workbook'
import { scanSessionFiles } from '../../session-scan'
import { createMemoryCheckpointStore } from '../../source-file-store'
import { createClaudeAdapter } from '../claude/adapter'
import { createCodexAdapter } from '../codex/adapter'
import { createGrokAdapter } from '../grok/adapter'
import { createAntigravityAdapter } from './adapter'

test('corrupt or missing Antigravity sources never block Codex, Claude Code, or Grok Build', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-agy-fault-'))
  try {
    const now = '2026-12-09T04:00:00.000Z'
    const day = statDay(now, 'Asia/Shanghai')
    const codexHome = path.join(root, 'codex')
    const claudeHome = path.join(root, 'claude')
    const grokHome = path.join(root, 'grok')
    const agyBroken = path.join(root, 'agy-broken')
    const agyPartial = path.join(root, 'agy-partial')

    mkdirSync(path.join(codexHome, 'sessions'), { recursive: true })
    mkdirSync(path.join(claudeHome, 'projects', 'demo'), { recursive: true })
    mkdirSync(path.join(grokHome, 'ws-1'), { recursive: true })
    writeFileSync(agyBroken, 'not-a-directory', 'utf8')

    const agyTranscript = path.join(agyPartial, 'brain', 'cid-partial', '.system_generated', 'logs', 'transcript.jsonl')
    mkdirSync(path.dirname(agyTranscript), { recursive: true })
    // Corrupt JSON line + valid line, missing companion .db
    writeFileSync(
      agyTranscript,
      [
        '{"corrupt_json_input_tokens":',
        JSON.stringify({
          step_index: 1,
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          created_at: now,
          model: 'gemini-4-neon-high',
          input_tokens: 10,
          cache_read_tokens: 5,
          output_tokens: 3,
        }),
      ].join('\n'),
      'utf8',
    )

    writeFileSync(
      path.join(codexHome, 'sessions', 'one.jsonl'),
      JSON.stringify({
        timestamp: now,
        type: 'token_usage_record',
        payload: {
          response_id: 'codex-resp-1',
          usage: {
            input_tokens: 20,
            cached_input_tokens: 8,
            cache_write_input_tokens: 0,
            output_tokens: 2,
            reasoning_output_tokens: 0,
            total_tokens: 22,
          },
        },
      }),
      'utf8',
    )
    writeFileSync(
      path.join(claudeHome, 'projects', 'demo', 'one.jsonl'),
      JSON.stringify({
        type: 'assistant',
        timestamp: now,
        message: {
          id: 'claude-msg-1',
          model: 'claude-sonnet-4-5',
          usage: { input_tokens: 10, cache_read_input_tokens: 4, cache_creation_input_tokens: 6, output_tokens: 3 },
        },
      }),
      'utf8',
    )
    writeFileSync(
      path.join(grokHome, 'ws-1', 'updates.jsonl'),
      JSON.stringify({
        method: 'session/update',
        params: {
          sessionId: 'grok-sess-1',
          update: {
            sessionUpdate: 'turn_completed',
            prompt_id: 'grok-prompt-1',
            usage: { modelUsage: { 'grok-4.7': { inputTokens: 12, outputTokens: 4, cachedReadTokens: 2, cacheCreationTokens: 0 } } },
          },
        },
        _meta: { eventId: 'grok-evt-1', agentTimestampMs: Date.parse(now) },
      }),
      'utf8',
    )

    const missingAdapter = createAntigravityAdapter([{ kind: 'direct', path: path.join(root, 'absent') }])
    const deniedAdapter = createAntigravityAdapter([{ kind: 'direct', path: agyBroken }])
    assert.equal(missingAdapter.discover()[0]?.readability, 'not-found')
    assert.equal(deniedAdapter.discover()[0]?.readability, 'denied')

    const codexAdapter = createCodexAdapter(codexHome)
    const claudeAdapter = createClaudeAdapter(claudeHome)
    const grokAdapter = createGrokAdapter(grokHome)
    const partialAgy = createAntigravityAdapter([{ kind: 'direct', path: agyPartial }])
    const adapters = [codexAdapter, claudeAdapter, grokAdapter, deniedAdapter, partialAgy]
    const store = createMemoryEventStore()
    const checkpoints = createMemoryCheckpointStore()
    await scanSessionFiles({ adapters, store, checkpoints, timeZone: 'Asia/Shanghai' })

    const query = {
      projectId: null,
      groupId: null,
      toolId: null,
      model: null,
      startDay: day,
      endDay: day,
      today: day,
      timeZone: 'Asia/Shanghai',
    }
    const report = buildUsageReport(
      store.events().map((event) => ({ event, projectId: null, projectName: null })),
      query,
      [codexAdapter.descriptor, claudeAdapter.descriptor, grokAdapter.descriptor, partialAgy.descriptor],
    )
    // Codex 22 + Claude 23 + Grok 16 + Antigravity 18 = 79
    assert.equal(metricValue(report.totals.total), 79)

    const sheets = readXlsxSheets(new Uint8Array(await workbookBytes(buildWorkbookSnapshot(report, query, now))))
    assert.equal(sheets.find((item) => item.name === '汇总')?.rows.find((row) => row[0] === '总量')?.[1], 79)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
