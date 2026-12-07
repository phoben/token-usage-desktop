import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldRefreshLedger } from './refresh-visibility'

test('only a user-visible window refreshes the ledger', () => {
  assert.equal(shouldRefreshLedger(false), false)
  assert.equal(shouldRefreshLedger(true), true)
})