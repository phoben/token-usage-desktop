import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isInsideDirectory } from './directory-exclusion'
import { readExcludedDirectories, writeExcludedDirectories } from './excluded-directories'

test('an excluded directory covers itself and its children', () => {
  const root = path.resolve('D:/work/bots')
  assert.equal(isInsideDirectory(root, root), true)
  assert.equal(isInsideDirectory(root, path.join(root, 'super-2')), true)
  assert.equal(isInsideDirectory(root, path.join(root, 'super-2', 'src')), true)
  assert.equal(isInsideDirectory(`${root}\\`, path.join(root, 'super-2')), true)
  assert.equal(isInsideDirectory(root, path.resolve('D:/work/bots-extra')), false)
  assert.equal(isInsideDirectory(root, path.resolve('D:/work')), false)
})

test('excluded directories collapse a child into its parent and ignore a missing file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'excluded-directories-'))
  assert.deepEqual(readExcludedDirectories(dir), [])
  const parent = path.resolve('D:/work/bots')
  const saved = writeExcludedDirectories(dir, [parent, path.join(parent, 'super-2'), 'relative/nope', parent])
  assert.deepEqual(saved, [parent])
  assert.deepEqual(readExcludedDirectories(dir), [parent])
})
