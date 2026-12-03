import { createReadStream, readFileSync, existsSync, realpathSync, statSync } from 'node:fs'
import { resolve, relative, isAbsolute, basename, dirname, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createInterface } from 'node:readline'
import { homedir } from 'node:os'

function requireThat(ok, message) {
  if (!ok) throw new Error(message)
}

const read = file => readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
const inside = (root, file) => {
  const diff = relative(root, file)
  return diff !== '..' && !diff.startsWith('..' + sep) && !isAbsolute(diff)
}

function projectFile(root, path) {
  requireThat(typeof path === 'string' && path.length > 0, '缺少项目内路径')
  const absolute = realpathSync(resolve(root, path))
  requireThat(inside(root, absolute) && statSync(absolute).isFile(), '引用必须指向项目内文件：' + path)
  return absolute
}

function verifiedEvidence(root, evidence) {
  requireThat(evidence?.quote?.trim(), '缺少可复读的依据原文')
  const source = read(projectFile(root, evidence.file))
  requireThat(source.includes(evidence.quote), '依据原文与文件不符：' + evidence.file)
  return evidence.quote
}

function stageRows(workflow) {
  const section = workflow.match(/^### 阶段模型配置\s*\n([\s\S]*?)(?=^#{1,3} |$(?![\s\S]))/m)
  requireThat(section, '生效 workflow 缺少阶段模型配置；请核查当前变体和默认分支')
  return section[1].split(/\r?\n/).filter(line => /^\|\s*\d+\.\d+\s/.test(line))
    .map(line => line.split('|').slice(1, -1).map(value => value.trim()))
}

// 角色定义只读配置区；注释示例以及多行说明中的模型字符串均无效。
function agentConfig(root, role) {
  const source = read(projectFile(root, '.codex/agents/' + role + '.toml')).split(/^developer_instructions\s*=/m)[0]
  const value = key => source.match(new RegExp('^' + key + '\\s*=\\s*["\']([^"\']+)["\']', 'm'))?.[1]
  requireThat(value('name') === role, '角色定义与派发角色不同')
  return { model: value('model'), reasoning_effort: value('model_reasoning_effort') }
}

function verifyRoutes(root, workflow, decisions, role) {
  requireThat(Array.isArray(decisions), '需要提供本次技能路由判断 routes')
  const conditionSection = workflow.match(/^#### 条件工程方法\s*\n([\s\S]*?)(?=^#|^\[\/|$(?![\s\S]))/m)
  const conditions = [...(conditionSection?.[1] ?? '').matchAll(/^\|[^|]+\|\s*`([\w-]+)`/gm)].map(match => match[1])
  const skillSection = workflow.match(/^### Skill Routing\s*\n([\s\S]*?)(?=^#|$(?![\s\S]))/m)?.[1] ?? ''
  const routingRows = skillSection.split(/\r?\n/).filter(line => line.startsWith('|')).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
  if (role !== '主会话') requireThat(routingRows.some(([, provider]) => provider?.includes(role)), '当前 workflow 的技能路由缺少该原生角色：' + role)
  const seen = new Set()
  for (const item of decisions) {
    requireThat(typeof item.name === 'string' && /^[\w-]+$/.test(item.name) && !seen.has(item.name), '无效或重复的技能名')
    seen.add(item.name)
    const match = routingRows.find(([trigger, provider]) => item.trigger ? trigger === item.trigger : provider?.includes(item.name))
    requireThat(conditions.includes(item.name) || match, '当前流程未列出此技能：' + item.name)
    if (match && !match[1].includes(item.name)) {
      requireThat(/如|优先|可用/.test(match[1]) && item.reason?.trim(), '替代能力缺少流程许可或理由')
    }
    if (item.applicable === false) {
      requireThat(item.reason?.trim(), '跳过条件技能须说明理由：' + item.name)
      continue
    }
    if (item.kind === 'agent' || item.kind === 'tool') {
      requireThat(item.applicable === true && match && (match[2].includes('工具') || match[2].includes('平台能力') || match[2].includes('Agent')), '当前路由不支持声明的能力类型')
      if (item.kind === 'agent') {
        requireThat(item.name === role, '原生代理不符')
        agentConfig(root, role)
      } else {
        verifiedEvidence(root, item.invocation)
      }
      verifiedEvidence(root, item.result)
      continue
    }
    requireThat(item.applicable === true && item.file && basename(item.file) === 'SKILL.md', '缺少真实技能入口：' + item.name)
    const skillPath = realpathSync(resolve(root, item.file))
    const codexHome = resolve(process.env.CODEX_HOME || resolve(homedir(), '.codex'))
    const roots = [resolve(root, '.agents/skills'), resolve(homedir(), '.agents/skills'), resolve(codexHome, 'skills'), resolve(codexHome, 'plugins/cache')]
    requireThat(roots.some(base => existsSync(base) && inside(realpathSync(base), skillPath)), '技能来源不属于已知 Codex 技能目录：' + item.name)
    const skill = read(skillPath)
    const declared = skill.match(/^---\s*\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1].match(/^name:\s*["']?([\w-]+)["']?\s*$/m)?.[1]
    requireThat(declared === item.name, '技能声明与映射不符：' + item.name)
    requireThat(item.instruction?.trim() && skill.includes(item.instruction), '技能依据与入口原文不符：' + item.name)
    verifiedEvidence(root, item.result)
  }
  if (role === '主会话' && routingRows.some(([,provider]) => provider === 'trellis-brainstorm'))
    requireThat(decisions.some(item => item.name === 'trellis-brainstorm' && item.applicable), '设计阶段须核实需求收敛技能')
  for (const name of conditions) requireThat(seen.has(name), '条件路由缺少适用性判断：' + name)
}

export function verifyDispatch(root, task, workflowFile, request) {
  root = realpathSync(root)
  requireThat(/^\.trellis\/tasks\/(?!.*(?:^|\/)\.\.(?:\/|$))[^\r\n]+$/.test(task), '需要真实项目任务路径')
  const taskJson = projectFile(root, task + '/task.json')
  const taskDir = dirname(taskJson)
  const info = JSON.parse(read(taskJson))
  const workflow = read(projectFile(root, workflowFile))
  const rows = stageRows(workflow).filter(([description]) => description.split(/\s/)[0] === request.step)
  requireThat(rows.length === 1, '阶段模型配置缺失或重复：' + request.step)
  const [,role,defaultModel,defaultEffort] = rows[0]
  let expected = { model: defaultModel, reasoning_effort: defaultEffort }
  if (request.override) {
    const quote = verifiedEvidence(root, request.override.evidence)
    for (const key of ['model','reasoning_effort']) {
      requireThat(request.override[key]?.trim() && quote.includes(request.override[key]), '覆盖值须出现在明确批准的证据中')
    }
    expected = {model: request.override.model, reasoning_effort: request.override.reasoning_effort}
  }
  requireThat(request.agent_type === role, '阶段要求的角色为 ' + role)
  requireThat(request.model === expected.model && request.reasoning_effort === expected.reasoning_effort,
    '型号或强度不符，应为 ' + expected.model + ' / ' + expected.reasoning_effort)
  if (role !== '主会话') {
    requireThat(['trellis-implement','trellis-check','trellis-research'].includes(role), '流程角色无法在本平台验证')
    const config = agentConfig(root, role)
    for (const key of Object.keys(config)) requireThat(!config[key] || config[key] === request[key], '角色固定配置冲突：' + key)
    requireThat(request.fork_turns === 'none', '显式型号必须使用独立上下文 fork_turns=none')
    const lines = (request.message ?? '').split(/\r?\n/)
    requireThat(lines[0] === 'Active task: ' + task, '派发首行与实际任务不符')
    requireThat(lines[1] === '你是 ' + role + '，直接执行本角色工作，不再派发 implement/check。', '缺少准确的原生角色和递归边界')
    requireThat(lines.slice(2).join('').trim(), '缺少本次任务交接正文')
    const manifest = role === 'trellis-check' ? 'check.jsonl' : role === 'trellis-implement' ? 'implement.jsonl' : null
    if (manifest) {
      requireThat(info.status === 'in_progress', '实施或检查要求任务已进入 in_progress')
      const entries = read(projectFile(root, relative(root, resolve(taskDir, manifest)))).trim().split(/\r?\n/).map(line => JSON.parse(line))
      for (const entry of entries) {
        requireThat(entry.reason?.trim(), '清单条目缺少依据')
        requireThat(typeof entry.file === 'string' && !isAbsolute(entry.file) && !entry.file.includes('\\'), '清单需使用仓库相对路径')
        const file = projectFile(root, entry.file)
        requireThat(inside(resolve(root, '.trellis/spec'), file) || inside(resolve(taskDir, 'research'), file), '清单仅允许项目规范和本任务研究')
      }
      const artifacts = [manifest, 'prd.md']
      for (const optional of ['design.md','implement.md']) if (existsSync(resolve(taskDir,optional))) artifacts.push(optional)
      let end = 0
      for (const name of artifacts) {
        projectFile(root, task + '/' + name)
        const at = request.message.indexOf(name,end)
        requireThat(at >= 0, '交接缺少按顺序加载的任务上下文：' + name)
        end = at + name.length
      }
    }
  }
  verifyRoutes(root, workflow, request.routes, role)
  return {passed:true, task, step:request.step, role, workflow:workflowFile, ...expected,
    verification:'派发前请求与规范一致；实际运行模型和规范加载情况需核对宿主回执。'}
}

export function effectiveWorkflow(root, task) {
  const native = resolve(root, '.trellis/scripts/common/workflow_selection.py')
  if (existsSync(native)) {
    const program = [
      'import json, sys',
      'from pathlib import Path',
      'r=Path(sys.argv[1]); t=r/sys.argv[2]; sys.path.insert(0,str(r/".trellis/scripts"))',
      'from common.workflow_selection import workflow_md_for_task',
      'from common.config import get_default_workflow',
      'from common.workflow_selection import _developer_workflow_id',
      'selected=workflow_md_for_task(r,t)',
      'wanted=json.loads((t/"task.json").read_text(encoding="utf-8-sig")).get("workflow") or _developer_workflow_id(r) or get_default_workflow(r)',
      'if wanted and selected != r/".trellis"/"workflows"/(wanted+".md"): sys.exit("选择的流程未生效："+str(wanted))',
      'print(selected)'
    ].join('\n')
    const run = spawnSync('python',['-c',program,root,task],{encoding:'utf8'})
    requireThat(run.status === 0 && !run.stderr?.trim(), '原生流程解析失败或发生回落：' + (run.stderr ?? run.error ?? ''))
    return relative(root,run.stdout.trim()).split(sep).join('/')
  }
  throw new Error('缺少 Trellis 原生流程解析器；请先核对默认分支与工作树版本')
}

// 读取原生记录中的元数据，不输出对话、工具结果或账号信息。
export async function verifyReceipt(file, root, request, sessionRoot = resolve(process.env.CODEX_HOME || resolve(homedir(), '.codex'), 'sessions')) {
  const path = realpathSync(file)
  requireThat(inside(realpathSync(sessionRoot), path), '回执须来自当前宿主的会话记录目录')
  requireThat(request.session_id && request.turn_id, '需指定待核实的宿主会话及轮次')
  const stream = createReadStream(path, {encoding:'utf8'})
  const lines = createInterface({input:stream, crlfDelay:Infinity})
  let metadata = false
  let context = false
  try {
    for await (const line of lines) {
      if (!line.trim()) continue
      const event = JSON.parse(line)
      const record = event.payload
      if (event.type === 'session_meta' && (record.id ?? record.session_id) === request.session_id) {
        requireThat(realpathSync(root) === realpathSync(record.cwd), '回执工作区不符')
        if (request.agent_type !== '主会话') {
          const spawn = record.source?.subagent?.thread_spawn
          requireThat(request.parent_thread_id && spawn?.parent_thread_id === request.parent_thread_id &&
            spawn.agent_role === request.agent_type, '父线程或原生角色回执不符')
        } else {
          requireThat(!record.source?.subagent, '主会话型号不能采用子代理回执')
        }
        metadata = true
      }
      if (event.type === 'turn_context' && record.turn_id === request.turn_id) {
        requireThat(record.model === request.model && record.effort === request.reasoning_effort, '实际运行型号或强度与派发请求不符')
        context = true
      }
      if (metadata && context) break
    }
  } finally {
    lines.close()
    stream.destroy()
  }
  requireThat(metadata && context, '宿主未提供匹配的模型回执')
  return {model:request.model, effort:request.reasoning_effort, session_id:request.session_id, turn_id:request.turn_id}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const {values} = parseArgs({options:{root:{type:'string',default:'.'},task:{type:'string'},request:{type:'string'},receipt:{type:'string'}}})
    const root = realpathSync(values.root)
    requireThat(values.task && values.request, '用法：node .trellis/scripts/project/agent-dispatch-check.mjs --task <任务目录> --request <请求JSON> [--root <项目根>]')
    const current = spawnSync('python',[resolve(root,'.trellis/scripts/task.py'),'current'],{encoding:'utf8',cwd:root})
    requireThat(current.status === 0 && current.stdout.trim().replaceAll('\\','/') === values.task,'当前会话的活动任务与输入不同，不能冒用其他任务')
    const request = JSON.parse(read(resolve(values.request)))
    const result = verifyDispatch(root, values.task, effectiveWorkflow(root, values.task), request)
    if (values.receipt) {
      result.runtime = await verifyReceipt(values.receipt, root, request)
      result.verification = '宿主回执已核对型号、强度和会话身份；仅凭回执仍不能证明规范已被应用。'
    }
    console.log(JSON.stringify(result,null,2))
  } catch(error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
