import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { parseScanMode, scanIntervalMs } from '../shared/contracts/scan-interval'
import { readScanMode, writeScanMode } from './scan-mode'

test('a missing scan mode is the 120 second standard interval', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scan-mode-'))
  assert.equal(readScanMode(dir), 'standard')
  assert.equal(scanIntervalMs(readScanMode(dir)), 120_000)
})

test('scan mode accepts only 60, 120 and 300 seconds', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scan-mode-'))
  assert.equal(scanIntervalMs('live'), 60_000)
  assert.equal(scanIntervalMs('standard'), 120_000)
  assert.equal(scanIntervalMs('delayed'), 300_000)
  assert.throws(() => parseScanMode('fast'), /扫描间隔无效/)
  assert.throws(() => parseScanMode(5_000), /扫描间隔无效/)
  assert.equal(writeScanMode(dir, 'delayed'), 'delayed')
  assert.equal(readScanMode(dir), 'delayed')
  writeFileSync(path.join(dir, 'scan-mode'), 'fast', 'utf8')
  assert.equal(readScanMode(dir), 'standard')
})
