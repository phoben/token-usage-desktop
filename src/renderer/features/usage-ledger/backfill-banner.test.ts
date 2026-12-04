import assert from 'node:assert/strict'
import test from 'node:test'
import type { BackfillProgress } from '@shared/contracts/backfill-progress'
import { overallBackfillRatio } from '@shared/contracts/backfill-progress'
import { presentBackfillBanner } from './backfill-banner'

const codexTool = {
  toolId: 'codex',
  displayName: 'Codex',
  iconKey: 'codex',
  todayIndexed: 2,
  todayTotal: 2,
  historyIndexed: 1,
  historyTotal: 4,
}

const pending: BackfillProgress = {
  waveId: '3',
  tools: [codexTool],
}

test('banner keeps only in-progress tools and a short title', () => {
  const model = presentBackfillBanner(pending, null)
  assert.equal(model?.title, '建立账本')
  assert.equal(model?.rows.length, 1)
  assert.equal(model?.rows[0]?.ratio, 0.5)
  assert.equal(model?.overallPercent, '50%')
  assert.equal(model?.waveId, '3')
})

test('overall backfill ratio sums indexed and total files across tools', () => {
  assert.equal(overallBackfillRatio(pending.tools), 0.5)
})

test('finished tools are omitted from the sidebar rows', () => {
  const model = presentBackfillBanner(
    {
      waveId: '3',
      tools: [
        { ...codexTool, historyIndexed: 4 },
        {
          toolId: 'claude',
          displayName: 'Claude Code',
          iconKey: 'claude',
          todayIndexed: 0,
          todayTotal: 2,
          historyIndexed: 0,
          historyTotal: 0,
        },
      ],
    },
    null,
  )
  assert.equal(model?.rows.length, 1)
  assert.equal(model?.rows[0]?.toolId, 'claude')
})

test('dismiss hides the current wave and a finished wave disappears', () => {
  assert.equal(presentBackfillBanner(pending, '3'), null)
  assert.equal(
    presentBackfillBanner(
      {
        waveId: '3',
        tools: [{ ...codexTool, historyIndexed: 4 }],
      },
      null,
    ),
    null,
  )
})