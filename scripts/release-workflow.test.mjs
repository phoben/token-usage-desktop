import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const workflow = await readFile('.github/workflows/release.yml', 'utf8').catch(() => '')

test('release workflow pins Tencent publisher dependencies', { skip: workflow.length === 0 }, () => {
  assert.match(workflow, /cos-python-sdk-v5==1\.9\.44/)
  assert.match(workflow, /tccli==3\.0\.1350\.1/)
  assert.match(workflow, /tencentcloud-sdk-python==3\.0\.1350/)
  assert.doesNotMatch(workflow, /tencentcloud-cli/)
})

test('release workflow keeps token-usage prefix and stable helper argv', { skip: workflow.length === 0 }, () => {
  assert.match(workflow, /token-usage/)
  assert.match(workflow, /COS_PREFIX must be token-usage/)
  assert.match(workflow, /publish-stable-manifest\.py/)
  assert.doesNotMatch(workflow, /python -c /)
})

test('release workflow wires Tencent CLI credentials from COS secrets', { skip: workflow.length === 0 }, () => {
  assert.match(workflow, /TENCENTCLOUD_SECRET_ID: \$\{\{ secrets\.COS_SECRET_ID \}\}/)
  assert.match(workflow, /TENCENTCLOUD_SECRET_KEY: \$\{\{ secrets\.COS_SECRET_KEY \}\}/)
})

test('release workflow publishes manual GitHub Release assets after CDN publish', { skip: workflow.length === 0 }, () => {
  assert.match(workflow, /gh release create/)
  assert.match(workflow, /gh release upload/)
  assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}/)
  assert.match(workflow, /Publish GitHub Release assets/)
})