import { execFileSync } from 'node:child_process'
import { windowsZoneToIana } from './windows-zone-map'

export function parseTimeZoneKeyName(output: string): string | null {
  for (const line of output.split(/\r?\n/)) {
    const match = /TimeZoneKeyName\s+REG_SZ\s+(.+)$/.exec(line.trim())
    const name = match?.[1]?.trim()
    if (name !== undefined && name.length > 0) {
      return name
    }
  }
  return null
}

export function ianaForWindowsZone(windowsId: string): string | null {
  return windowsZoneToIana[windowsId] ?? null
}

export function timeZoneFromRegistryOutput(output: string, fallback: string): string {
  const windowsId = parseTimeZoneKeyName(output)
  if (windowsId === null) {
    return fallback
  }
  return ianaForWindowsZone(windowsId) ?? fallback
}

export function readWindowsTimeZone(readOutput: () => string = readRegistryOutput, fallback = intlTimeZone()): string {
  try {
    return timeZoneFromRegistryOutput(readOutput(), fallback)
  } catch {
    return fallback
  }
}

function intlTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone
}

function readRegistryOutput(): string {
  return execFileSync(
    'reg',
    ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation', '/v', 'TimeZoneKeyName'],
    { encoding: 'utf8', windowsHide: true },
  )
}
