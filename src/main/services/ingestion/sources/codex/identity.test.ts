import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeByRepository, projectForNewRecord } from '../../../usage/attribution'
import { applyEvents } from '../../../usage/apply'
import { createMemoryEventStore } from '../../../usage/memory-store'
import { buildUsageReport } from '../../../usage/report'
import { statDay } from '../../../usage/aggregate'
import { parseCodexRollout } from './parse'
import { readSessionEvidence, repositoryIdentity, repositoryProfile } from './identity'

const repoUrl = 'https://user:secret@example.invalid/sample/repo.git'
const otherUrl = 'ssh://git@example.invalid/other/repo.git'
const mainDir = 'D:/sample/main'
const worktreeDir = 'D:/sample/worktree'

test('a repository url is a stable identity and a path is not', () => {
  const withUser = repositoryIdentity(repoUrl)
  const plain = repositoryIdentity('https://example.invalid/sample/repo')
  assert.equal(withUser, plain)
  assert.equal(repositoryIdentity('file:///D:/sample/main'), null)
  assert.equal(repositoryIdentity(mainDir), null)
  assert.notEqual(repositoryIdentity(otherUrl), withUser)
  assert.equal(JSON.stringify(withUser).includes('example.invalid'), false)
  assert.equal(JSON.stringify(withUser).includes('secret'), false)
  const profile = repositoryProfile(repoUrl, { branch: 'main', author_name: 'Ada', author_email: 'ada@example.invalid' })
  assert.equal(profile?.name, 'sample/repo')
  assert.equal(profile?.owner, 'sample')
  assert.equal(profile?.remoteUrl, 'https://example.invalid/sample/repo')
  assert.equal(profile?.authorName, 'Ada')
  assert.equal(profile?.authorEmail, 'ada@example.invalid')
  assert.equal(profile?.branch, 'main')
  assert.equal(profile?.remoteUrl.includes('secret'), false)
})

test('real-shaped sessions reach attribution only when the repository url exists', () => {
  const identified = rollout('response-main', mainDir, repoUrl)
  const sameRepo = rollout('response-worktree', worktreeDir, 'https://example.invalid/sample/repo.git')
  const pathOnly = rollout('response-path', mainDir, null)
  const other = rollout('response-other', 'D:/sample/other', otherUrl)
  const samples = [identified, sameRepo, pathOnly, other]
  for (const sample of samples) {
    const packed = JSON.stringify(sample.evidence)
    assert.equal(packed.includes('secret'), false)
    assert.equal(packed.includes('user:secret'), false)
  }
  assert.equal(identified.evidence?.profile?.name, 'sample/repo')
  assert.equal(identified.evidence?.label, mainDir)
  assert.equal(other.evidence?.profile?.name, 'other/repo')
  const merged = mergeByRepository(
    samples.map((sample) => ({ id: sample.evidence === null ? sample.responseId : sample.responseId, evidence: sample.evidence ?? emptyEvidence(sample.responseId) })),
  )
  assert.equal(merged.projects.length, 2)
  assert.deepEqual(merged.unassignedIds, ['response-path'])
  const store = createMemoryEventStore()
  applyEvents(
    store,
    samples.flatMap((sample) => sample.events),
  )
  const today = statDay('2026-12-03T01:00:00.000Z', 'Asia/Shanghai')
  const report = buildUsageReport(
    store.events().map((event) => {
      const sample = samples.find((item) => item.events.some((candidate) => candidate.eventKey === event.eventKey))
      const evidence = sample?.evidence ?? null
      const projectId = evidence?.repoId === null || evidence?.repoId === undefined ? null : projectForNewRecord(evidence, [])
      return {
        event,
        projectId,
        projectName: sample?.evidence?.profile?.name ?? (projectId === null ? null : `仓库 ${projectId.slice(-6)}`),
        directory: evidence === null || projectId === null ? null : { directoryKey: evidence.directoryKey, label: evidence.label },
        directories: evidence === null || projectId === null ? [] : [{ directoryKey: evidence.directoryKey, label: evidence.label }],
      }
    }),
    {
      projectId: null,
      groupId: null,
      toolId: null,
      model: null,
      startDay: today,
      endDay: today,
      today,
      timeZone: 'Asia/Shanghai',
    },
    [],
  )
  assert.equal(report.projectsInScope.length, 2)
  assert.equal(report.unassignedEventCount, 1)
  assert.equal(report.totals.total.state, 'known')
  if (report.totals.total.state === 'known') {
    assert.equal(report.totals.total.value, 44)
  }
  const sample = report.projectsInScope.find((project) => project.projectName === 'sample/repo')
  assert.deepEqual(
    sample?.workspaces.map((workspace) => workspace.name),
    ['main', 'worktree'],
  )
  assert.equal(sample?.workspaces.some((workspace) => workspace.name.includes('D:')), false)
})

function emptyEvidence(responseId: string) {
  return { directoryKey: responseId, label: responseId, repoId: null }
}

function rollout(responseId: string, cwd: string, repositoryUrl: string | null): {
  responseId: string
  evidence: ReturnType<typeof readSessionEvidence>
  events: ReturnType<typeof parseCodexRollout>['events']
} {
  const git = repositoryUrl === null ? '' : `,"git":{"repository_url":${JSON.stringify(repositoryUrl)},"commit_hash":"abc123","branch":"main"}`
  const jsonl = [
    JSON.stringify({
      timestamp: '2026-12-03T01:00:00.000Z',
      type: 'session_meta',
      payload: JSON.parse(`{"cli_version":"0.0.0","cwd":${JSON.stringify(cwd)}${git}}`),
    }),
    JSON.stringify({
      timestamp: '2026-12-03T01:00:01.000Z',
      type: 'token_usage_record',
      payload: {
        response_id: responseId,
        usage: {
          input_tokens: 10,
          cached_input_tokens: 0,
          cache_write_input_tokens: 0,
          output_tokens: 1,
          reasoning_output_tokens: 0,
          total_tokens: 11,
        },
      },
    }),
  ].join('\n')
  return { responseId, evidence: readSessionEvidence(jsonl), events: parseCodexRollout(jsonl, 'codex-sessions').events }
}
