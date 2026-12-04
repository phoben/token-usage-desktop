import assert from 'node:assert/strict'
import test from 'node:test'
import { productionAdapters } from './production-registry'
import { finalizeProductionAdapters, PRODUCTION_TOOL_ALLOWLIST } from './production-allowlist'
import { createCursorAdapter } from './sources/cursor/adapter'

test('production adapters match the allowlist exactly', () => {
  assert.deepEqual(
    productionAdapters.map((adapter) => adapter.descriptor.toolId),
    [...PRODUCTION_TOOL_ALLOWLIST],
  )
})

test('finalizeProductionAdapters rejects tools that are not production-eligible', () => {
  assert.throws(
    () =>
      finalizeProductionAdapters([
        ...productionAdapters,
        createCursorAdapter('C:/Users/example/AppData/Roaming/Cursor'),
      ]),
    /未通过生产准入/,
  )
})