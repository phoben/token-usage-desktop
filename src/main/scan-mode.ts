import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseScanMode, type ScanMode } from '../shared/contracts/scan-interval'

const fileName = 'scan-mode'

export function readScanMode(userData: string): ScanMode {
  try {
    return parseScanMode(readFileSync(path.join(userData, fileName), 'utf8').trim())
  } catch {
    return 'standard'
  }
}

export function writeScanMode(userData: string, mode: ScanMode): ScanMode {
  const saved = parseScanMode(mode)
  writeFileSync(path.join(userData, fileName), saved, 'utf8')
  return saved
}
