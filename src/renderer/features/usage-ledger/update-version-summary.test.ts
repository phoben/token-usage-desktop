import assert from 'node:assert/strict'
import test from 'node:test'
import { formatUpdateReleaseDate } from './update-version-summary'

test('formatUpdateReleaseDate localizes valid ISO timestamps', () => {
  const formatted = formatUpdateReleaseDate('2026-12-06T03:47:24.071Z')
  assert.notEqual(formatted, null)
  assert.match(formatted ?? '', /2026/)
})

test('formatUpdateReleaseDate returns null for blank input', () => {
  assert.equal(formatUpdateReleaseDate(null), null)
  assert.equal(formatUpdateReleaseDate(''), null)
})
