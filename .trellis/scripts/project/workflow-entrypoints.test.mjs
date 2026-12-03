import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const repo = new URL('../../../', import.meta.url)
const text = path => readFileSync(new URL(path, repo), 'utf8')
const forms = new URL('.github/ISSUE_TEMPLATE/', repo)
const contract = JSON.parse(text('.github/issue-management.json'))
test('建单模板使用当前合同的分诊标签和原生类型', { skip: !existsSync(forms) && '目标仓库未配置 Issue 表单' }, () => {
  const found = new Set()
  for (const file of readdirSync(forms).filter(f => /^\d.*\.yml$/.test(f))) {
    const source = text('.github/ISSUE_TEMPLATE/' + file)
    const labels = /^labels: (.+)$/m.exec(source)
    assert.deepEqual(JSON.parse(labels[1]), [contract.labels.stage.triage], file)
    const type = /^type: (.+)$/m.exec(source)?.[1]?.trim()
    if (type) { assert.ok(Object.values(contract.types).includes(type), file); found.add(type) }
  }
  assert.deepEqual([...found].sort(), Object.values(contract.types).sort())
})
test('主会话入口包含阶段同步和派发核验', () => {
  for (const file of ['AGENTS.md', '.trellis/workflow.md']) {
    assert.ok(text(file).includes('.trellis/scripts/project/issue-stage-sync.mjs'), file)
    assert.ok(text(file).includes('workflow-dispatch-check'), file)
  }
  for (const action of ['labels', 'comments']) assert.ok(['automatic', 'confirm'].includes(contract.authority[action]), action)
  assert.ok([undefined, 'automatic', 'confirm'].includes(contract.authority.types))
})

test('默认流程在对应交付步骤调用门禁，并包含新会话复验指令', () => {
  const workflow = text('.trellis/workflow.md')
  const guide = text('.trellis/spec/guides/workflow-delivery-evidence.md')
  const section = step => {
    const prefix = '#### ' + step + ' '
    const start = workflow.indexOf(prefix)
    assert.ok(start >= 0, '缺少步骤 ' + step)
    return workflow.slice(start + prefix.length).split(/^#{2,4} /m)[0]
  }
  for (const [step, stage] of [['1.4', 'start'], ['3.4', 'commit'], ['3.6', 'archive'], ['3.7', 'push'], ['3.7', 'pr']]) {
    const command = '.trellis/scripts/project/task-delivery-gate.mjs --stage ' + stage
    assert.ok(section(step).includes(command), step)
    assert.ok(guide.includes(command), stage)
  }
  assert.match(section('2.2'), /新的独立子会话/)
  assert.match(section('3.7'), /更新 3\.5 的结果评论/)
  assert.match(text('.agents/skills/task-delivery/SKILL.md'), /后续门禁复用有效回执/)
})

test('项目默认使用共用发现入口、只读复盘角色及手动提交', () => {
  const workflow = text('.trellis/workflow.md')
  const discovery = '.trellis/scripts/project/inspect-workflows.py'
  assert.ok(workflow.includes(discovery))
  assert.ok(text('.trellis/spec/guides/github-issue-lifecycle.md').includes(discovery))
  assert.ok(existsSync(new URL(discovery, repo)))
  const role = text('.codex/agents/trellis-retrospective.toml')
  assert.match(role, /^name = "trellis-retrospective"$/m)
  assert.match(role, /^sandbox_mode = "read-only"$/m)
  const config = text('.trellis/config.yaml')
  assert.match(config, /^session_auto_commit: false$/m)
  assert.match(config, /^codex:\r?\n  dispatch_mode: auto$/m)
})
