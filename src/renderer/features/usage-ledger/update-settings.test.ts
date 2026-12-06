import assert from 'node:assert/strict'
import test from 'node:test'
import type { UpdateSnapshot } from '@shared/contracts/update-state'
import { updateActionLabel, updateHasAvailable, updateHint, updateProgressPercent, updateIsBusy } from './update-settings'

const baseSnapshot = (): UpdateSnapshot => ({
  enabled: true,
  currentVersion: '1.0.0',
  status: 'idle',
  available: null,
  progress: { downloadedBytes: 0, contentLength: null },
  error: null,
  lastManualCheck: null,
})

test('update settings labels cover manual outcomes and progress', () => {
  assert.equal(updateActionLabel(baseSnapshot()), '检查更新')
  assert.equal(updateActionLabel({ ...baseSnapshot(), lastManualCheck: 'upToDate' }), '检查更新')
  assert.match(updateHint({ ...baseSnapshot(), lastManualCheck: 'upToDate' }) ?? '', /已是最新/)
  assert.match(updateHint({ ...baseSnapshot(), status: 'error', error: 'check' }) ?? '', /暂时无法检查/)
  assert.equal(
    updateActionLabel({
      ...baseSnapshot(),
      status: 'available',
      available: { version: '1.1.0', date: null, notes: '' },
    }),
    '立即更新',
  )
  assert.equal(updateProgressPercent(50, 100), 50)
  assert.equal(updateProgressPercent(50, null), null)
  assert.equal(updateIsBusy('downloading'), true)
  assert.match(
    updateHint({
      ...baseSnapshot(),
      lastManualCheck: 'upToDate',
      status: 'available',
      available: { version: '1.1.0', date: null, notes: '' },
    }) ?? '',
    /发现新版本 1.1.0/,
  )
  assert.equal(updateIsBusy('idle'), false)
  assert.equal(updateHasAvailable(baseSnapshot()), false)
  assert.equal(
    updateHasAvailable({
      ...baseSnapshot(),
      status: 'available',
      available: { version: '1.1.0', date: null, notes: '' },
    }),
    true,
  )
})