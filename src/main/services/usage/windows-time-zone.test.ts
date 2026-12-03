import assert from 'node:assert/strict'
import test from 'node:test'
import { ianaForWindowsZone, parseTimeZoneKeyName, readWindowsTimeZone, timeZoneFromRegistryOutput } from './windows-time-zone'

const registry = `
HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation
    TimeZoneKeyName    REG_SZ    China Standard Time
`

test('registry text names China Standard Time as Asia/Shanghai without reading the machine', () => {
  assert.equal(parseTimeZoneKeyName(registry), 'China Standard Time')
  assert.equal(ianaForWindowsZone('China Standard Time'), 'Asia/Shanghai')
  assert.equal(timeZoneFromRegistryOutput(registry, 'UTC'), 'Asia/Shanghai')
  assert.equal(timeZoneFromRegistryOutput('unreadable', 'UTC'), 'UTC')
  assert.equal(
    readWindowsTimeZone(() => {
      throw new Error('do not touch the system zone')
    }, 'UTC'),
    'UTC',
  )
})
