import assert from 'node:assert/strict'
import test from 'node:test'
import { sidebarTipLines } from './sidebar-tip'

test('sidebar hover tip shows the repository name and author', () => {
  assert.deepEqual(
    sidebarTipLines({
      id: 'repo-1',
      name: 'phoben/aoy-erp',
      remoteUrl: 'https://github.com/phoben/aoy-erp.git',
      ownerName: 'phoben',
      authorName: 'Ada',
      authorEmail: 'ada@example.com',
      branchName: 'main',
    }),
    [
      { label: '仓库名称', value: 'phoben/aoy-erp' },
      { label: '作者', value: 'Ada <ada@example.com>' },
      { label: '远程地址', value: 'https://github.com/phoben/aoy-erp.git' },
      { label: '所有者', value: 'phoben' },
      { label: '分支', value: 'main' },
    ],
  )
})

test('sidebar hover tip keeps a missing author visible and skips blank fields', () => {
  assert.deepEqual(
    sidebarTipLines({
      id: 'repo-2',
      name: 'local-notes',
      remoteUrl: '  ',
      ownerName: null,
      authorName: '',
      authorEmail: null,
      branchName: null,
    }).map((line) => line.value),
    ['local-notes', '暂无'],
  )
  assert.deepEqual(sidebarTipLines({ id: 'all', name: '概览' }), [{ label: '范围', value: '用量概览' }])
})
