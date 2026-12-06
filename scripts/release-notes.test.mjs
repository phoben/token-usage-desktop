import assert from 'node:assert/strict'
import test from 'node:test'
import { readReleaseNotes, releaseNotesPath } from './release-notes.mjs'

test('readReleaseNotes loads short and full fields', async () => {
  const notes = await readReleaseNotes('1.0.4')
  assert.match(notes.short, /待归属/)
  assert.match(notes.full, /### 修复/)
  assert.equal(releaseNotesPath('1.0.4').endsWith('release-notes\\1.0.4.json') || releaseNotesPath('1.0.4').endsWith('release-notes/1.0.4.json'), true)
})

test('readReleaseNotes rejects missing files', async () => {
  await assert.rejects(() => readReleaseNotes('9.9.9'), /missing/)
})
