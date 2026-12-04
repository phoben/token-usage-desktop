import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldRefreshLedger } from './refresh-visibility'

test('a hidden window does not refresh the ledger and a visible window does', () => {
  assert.equal(shouldRefreshLedger('hidden'), false)
  assert.equal(shouldRefreshLedger('visible'), true)
})
