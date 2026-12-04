import assert from 'node:assert/strict'
import test from 'node:test'
import { expandFromIconThreshold, projectInitial, resolveSidebarOnRelease, titleHideSidebarWidth } from './sidebar-layout'

test('sidebar release keeps intermediate widths until the title threshold', () => {
  const titleEdge = titleHideSidebarWidth()
  assert.deepEqual(resolveSidebarOnRelease(200, false), { kind: 'expanded', width: 200 })
  assert.deepEqual(resolveSidebarOnRelease(titleEdge, false), { kind: 'expanded', width: titleEdge })
  assert.deepEqual(resolveSidebarOnRelease(titleEdge - 1, false), { kind: 'icon-only' })
})

test('a repository mark uses the uppercased first character of the name after the slash', () => {
  assert.equal(projectInitial('phoben/aoy-erp'), 'A')
  assert.equal(projectInitial('全部'), '全')
  assert.equal(projectInitial('  '), '·')
})

test('sidebar release expands from icon-only only past the hysteresis edge', () => {
  const expandEdge = expandFromIconThreshold()
  assert.deepEqual(resolveSidebarOnRelease(expandEdge - 1, true), { kind: 'icon-only' })
  assert.deepEqual(resolveSidebarOnRelease(expandEdge, true), { kind: 'expanded', width: expandEdge })
})