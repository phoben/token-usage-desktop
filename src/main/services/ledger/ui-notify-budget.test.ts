import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planUiNotify } from './ui-notify-budget'

describe('planUiNotify', () => {
  it('fires immediately on the first notify', () => {
    assert.deepEqual(planUiNotify(0, 1_000, 120_000, false), { action: 'now' })
  })

  it('fires immediately after the scan interval has elapsed', () => {
    assert.deepEqual(planUiNotify(1_000, 121_000, 120_000, false), { action: 'now' })
  })

  it('schedules the remainder of the interval when too soon', () => {
    assert.deepEqual(planUiNotify(1_000, 21_000, 120_000, false), { action: 'wait', delayMs: 100_000 })
  })

  it('does not stack another timer while one is pending', () => {
    assert.deepEqual(planUiNotify(1_000, 21_000, 120_000, true), { action: 'noop' })
  })
})
