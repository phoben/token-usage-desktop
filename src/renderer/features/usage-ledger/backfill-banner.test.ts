import assert from 'node:assert/strict'
import test from 'node:test'
import type { BackfillProgress } from '@shared/contracts/backfill-progress'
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

test('banner explains history backfill after today is indexed', () => {
  const model = presentBackfillBanner(pending, null)
  assert.equal(model?.detail, '今日用量已可查看；较早记录仍在补入。')
  assert.equal(model?.rows[0]?.label, '今日 2/2 · 较早记录 1/4')
  assert.equal(model?.rows[0]?.ratio, 0.5)
})

test('banner says today is still being read', () => {
  const model = presentBackfillBanner(
    {
      waveId: '3',
      tools: [{ ...codexTool, todayIndexed: 0, todayTotal: 2, historyIndexed: 0, historyTotal: 0 }],
    },
    null,
  )
  assert.equal(model?.detail, '正在读取今日记录')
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
