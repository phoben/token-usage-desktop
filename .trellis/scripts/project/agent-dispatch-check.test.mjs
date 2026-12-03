import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, dirname } from 'node:path'
import { verifyDispatch, effectiveWorkflow, verifyReceipt } from './agent-dispatch-check.mjs'

const task = '.trellis/tasks/example'
const workflowFile = '.trellis/workflow.md'
function fixture(t) {
  const root = mkdtempSync(resolve(tmpdir(), 'aoy-dispatch-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  function put(path, content) {
    const file = resolve(root, path)
    mkdirSync(dirname(file), {recursive:true})
    writeFileSync(file, content)
  }
  put(workflowFile, [
    '### 阶段模型配置', '| 2.1 编码实施 | trellis-implement | test-model | high | 实施 |',
    '### Skill Routing', '| 按行为实施 | trellis-implement | Agent |',
    '#### 条件工程方法', '| 领域建模 | `domain-modeling` | 本地 | 决策 |'
  ].join('\n'))
  put(task+'/task.json','{"status":"in_progress"}')
  put(task+'/prd.md','产品编号唯一。')
  put(task+'/implement.jsonl','{"file":".trellis/spec/guides/domain.md","reason":"领域依据"}')
  put('.trellis/spec/guides/domain.md','业务范围')
  put('.codex/agents/trellis-implement.toml','name = "trellis-implement"\n# model = "旧示例"')
  put('.agents/skills/domain-modeling/SKILL.md','---\nname: domain-modeling\n---\n确定领域词汇')
  const request = {step:'2.1',agent_type:'trellis-implement',model:'test-model',reasoning_effort:'high',fork_turns:'none',
    message:'Active task: '+task+'\n你是 trellis-implement，直接执行本角色工作，不再派发 implement/check。\n依次读取 implement.jsonl 引用、prd.md。实现并验收产品编号。',
    routes:[{name:'domain-modeling',applicable:true,file:'.agents/skills/domain-modeling/SKILL.md',instruction:'确定领域词汇',
      result:{file:task+'/prd.md',quote:'产品编号唯一'}}]}
  return {root,put,request,run:() => verifyDispatch(root,task,workflowFile,request)}
}

test('真实文件、路由依据和角色配置匹配，结果只确认派发请求', t=>{
  const f=fixture(t)
  assert.equal(f.run().passed,true)
  assert.equal(f.run().runtime,undefined)
})
test('角色、首行、递归边界、模型、强度和独立上下文均需匹配', t=>{
  for(const [key,val] of Object.entries({agent_type:'worker',message:'开始',model:'other',reasoning_effort:'low',fork_turns:'all'})){
    const f=fixture(t);f.request[key]=val;assert.throws(f.run)
  }
  const f=fixture(t);f.request.message='Active task: '+task+'\n开始';assert.throws(f.run,/角色/)
})
test('缺少入口、原文不符、清单失效或漏判条件时阻止派发',t=>{
  const f=fixture(t)
  f.request.routes[0].file='missing';assert.throws(f.run)
  f.request.routes[0].file='.agents/skills/domain-modeling/SKILL.md';f.request.routes[0].result.quote='不存在';assert.throws(f.run,/原文/)
  f.request.routes=[];assert.throws(f.run,/缺少适用性判断/)
  f.request.routes=[{name:'domain-modeling',applicable:false,reason:'本轮只做文案'}]
  assert.equal(f.run().passed,true)
  f.put(task+'/implement.jsonl','{"_example":"placeholder"}');assert.throws(f.run)
})
test('旧工作树缺少原生选择器时报告缺项',t=>{
  const f=fixture(t);assert.throws(()=>effectiveWorkflow(f.root,task),/原生流程解析器/)
})
test('回执必须匹配宿主身份、轮次及模型，未提供记录不能认定运行型号',async t=>{
  const f=fixture(t)
  Object.assign(f.request,{session_id:'child',parent_thread_id:'parent',turn_id:'turn'})
  const path='.sessions/test.jsonl'
  f.put(path,[{type:'session_meta',payload:{id:'child',cwd:f.root,source:{subagent:{thread_spawn:{parent_thread_id:'parent',agent_role:'trellis-implement'}}}}},
    {type:'turn_context',payload:{turn_id:'turn',model:'test-model',effort:'high'}}].map(JSON.stringify).join('\n'))
  const verify=()=>verifyReceipt(resolve(f.root,path),f.root,f.request,resolve(f.root,'.sessions'))
  assert.equal((await verify()).model,'test-model')
  f.request.parent_thread_id='wrong';await assert.rejects(verify,/父线程/)
  f.request.parent_thread_id='parent';f.request.reasoning_effort='low';await assert.rejects(verify,/实际运行/)
})

test('交接内容必须按任务工件实际存在顺序加载',t=>{
  const f=fixture(t)
  f.put(task+'/design.md','批准的技术约定')
  assert.throws(f.run,/design.md/)
  f.request.message+='再读 design.md。'
  assert.equal(f.run().passed,true)
})
