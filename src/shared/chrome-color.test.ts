import assert from 'node:assert/strict'
import test from 'node:test'
import { contentThemeColor } from './chrome-color'

test('window chrome accepts only the two content themes', () => {
  assert.equal(contentThemeColor('dark'), '#07080a')
  assert.equal(contentThemeColor('light'), '#f7f6f4')
  assert.equal(contentThemeColor('system'), null)
  assert.equal(contentThemeColor(''), null)
})
