import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveUserDataPath } from './user-data-path'

test('unpackaged data stays beside the real directory', () => {
  assert.equal(resolveUserDataPath(false, 'C:\\AppData\\Token Usage', undefined), 'C:\\AppData\\Token Usage-dev')
})

test('a packaged process keeps the real directory unless an isolate path is set', () => {
  assert.equal(resolveUserDataPath(true, 'C:\\AppData\\Token Usage', undefined), 'C:\\AppData\\Token Usage')
  assert.equal(resolveUserDataPath(true, 'C:\\AppData\\Token Usage', '  D:\\isolate  '), 'D:\\isolate')
})
