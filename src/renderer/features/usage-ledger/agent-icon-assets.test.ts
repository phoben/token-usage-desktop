import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const assetsDir = path.resolve(import.meta.dirname, '../../assets')
const iconDir = path.join(assetsDir, 'agent-icons')

test('orca agent png icons are bundled', () => {
  const pngs = readdirSync(iconDir).filter((file) => file.endsWith('.png'))
  assert.ok(pngs.length >= 35)
  for (const key of ['antigravity', 'cursor', 'grok', 'copilot', 'opencode', 'kimi', 'devin']) {
    assert.equal(existsSync(path.join(iconDir, `${key}.png`)), true, key)
  }
})

test('claude and codex vector marks are present', () => {
  assert.equal(existsSync(path.join(assetsDir, 'claude-code-icon.svg')), true)
  assert.equal(existsSync(path.join(assetsDir, 'codex-icon.svg')), true)
})