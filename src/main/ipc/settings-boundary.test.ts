import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const checks = [
  'src/main/ui-check.ts',
  'src/main/refresh-check.ts',
  'src/main/claude-refresh-check.ts',
  'src/main/export-check.ts',
  'src/main/lifecycle-check.ts',
  'src/main/ipc/settings-stand-in.ts',
]

test('only the formal entry registers the operating system login item', () => {
  const formal = readFileSync('src/main/index.ts', 'utf8')
  assert.equal(formal.includes('setLoginItemSettings('), true)
  assert.equal(formal.includes('registerSettingsIpc'), true)
  for (const file of checks) {
    assert.equal(readFileSync(file, 'utf8').includes('setLoginItemSettings('), false, file)
  }
})
