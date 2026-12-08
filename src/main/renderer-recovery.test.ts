import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { shouldReloadAfterChildGone, shouldReloadAfterRenderGone } from './renderer-recovery'

describe('renderer-recovery', () => {
  it('reloads after abnormal renderer exit', () => {
    assert.equal(shouldReloadAfterRenderGone({ reason: 'crashed' }), true)
    assert.equal(shouldReloadAfterRenderGone({ reason: 'oom' }), true)
    assert.equal(shouldReloadAfterRenderGone({ reason: 'killed' }), true)
  })

  it('ignores clean renderer exit', () => {
    assert.equal(shouldReloadAfterRenderGone({ reason: 'clean-exit' }), false)
  })

  it('reloads after GPU process exit', () => {
    assert.equal(shouldReloadAfterChildGone({ type: 'GPU', reason: 'crashed' }), true)
    assert.equal(shouldReloadAfterChildGone({ type: 'GPU Process', reason: 'oom' }), true)
  })

  it('ignores unrelated child exits', () => {
    assert.equal(shouldReloadAfterChildGone({ type: 'Utility', reason: 'crashed' }), false)
    assert.equal(shouldReloadAfterChildGone({ type: 'GPU', reason: 'clean-exit' }), false)
  })
})
