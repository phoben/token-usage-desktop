import assert from 'node:assert/strict'
import test from 'node:test'
import { sortSidebarProjects } from './sidebar-order'

test('sidebar projects with usage come first, largest amount first', () => {
  const sorted = sortSidebarProjects([
    { id: 'empty-z', name: 'zeta', today: null },
    { id: 'small', name: 'small', today: 10 },
    { id: 'empty-a', name: 'alpha', today: 0 },
    { id: 'large', name: 'large', today: 50 },
    { id: 'tied-b', name: 'beta', today: 50 },
  ])
  assert.deepEqual(
    sorted.map((project) => project.id),
    ['tied-b', 'large', 'small', 'empty-a', 'empty-z'],
  )
})
