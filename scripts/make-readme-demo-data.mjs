// 生成 README 截图用的虚构演示数据：只含用量数字、虚构仓库名与模型名，不含任何对话正文或标题。
// 用法：node scripts/make-readme-demo-data.mjs [输出目录，默认 out/readme-demo]
// 之后以环境变量指向该目录启动开发版：
//   TOKEN_USAGE_USER_DATA=<out>/userdata TOKEN_USAGE_CODEX_HOME=<out>/codex
//   TOKEN_USAGE_CLAUDE_HOME=<out>/claude TOKEN_USAGE_GROK_HOME=<out>/grok pnpm dev:browser
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const outDir = path.resolve(process.argv[2] ?? 'out/readme-demo')
const dayCount = 14
const now = Date.now()

// 固定种子，保证每次生成的分布一致。
let seed = 20261207
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 0x100000000
}
function between(min, max) {
  return Math.floor(min + random() * (max - min + 1))
}

const projects = [
  { owner: 'lumen-labs', repo: 'ledger-web', cwd: 'D:/work/ledger-web', weight: 5 },
  { owner: 'lumen-labs', repo: 'mobile-app', cwd: 'D:/work/mobile-app', weight: 3 },
  { owner: 'northwind', repo: 'erp-core', cwd: 'D:/work/erp-core', weight: 4 },
  { owner: 'northwind', repo: 'data-pipeline', cwd: 'D:/work/data-pipeline', weight: 2 },
  { owner: 'paperplane', repo: 'docs-site', cwd: 'D:/work/docs-site', weight: 1 },
]
const codexModels = ['gpt-6.2-sol', 'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terse']
const claudeModels = ['claude-opus-5-5', 'claude-sonnet-5-5']

rmSync(outDir, { recursive: true, force: true })
for (const name of ['userdata', 'grok', 'codex/sessions', 'claude/projects/demo-workspace']) {
  mkdirSync(path.join(outDir, name), { recursive: true })
}

function line(value) {
  return `${JSON.stringify(value)}\n`
}
function pad(value) {
  return String(value).padStart(2, '0')
}

let counter = 0
function nextId(prefix) {
  counter += 1
  return `${prefix}-${pad(counter)}-${Math.floor(random() * 0xffffff).toString(16)}`
}

function codexSession(project, dayIndex) {
  const sessionId = nextId('demo-codex')
  const dayBase = now - dayIndex * 24 * 60 * 60 * 1000
  const turns = between(3, 7)
  // 每个会话把轮次放在当天之前 9 小时内；今天的数据保证不晚于当前时刻。
  let cursor = dayBase - between(dayIndex === 0 ? 200 : 40, 560) * 60 * 1000
  const first = new Date(cursor)
  let text = line({
    timestamp: first.toISOString(),
    type: 'session_meta',
    payload: {
      id: sessionId,
      cwd: project.cwd,
      git: {
        repository_url: `https://github.com/${project.owner}/${project.repo}.git`,
        branch: 'main',
      },
    },
  })
  for (let turn = 0; turn < turns; turn += 1) {
    const turnId = `${sessionId}-t${turn}`
    const model = codexModels[between(0, codexModels.length - 1)]
    const responses = between(1, 4)
    text += line({ timestamp: new Date(cursor).toISOString(), type: 'turn_context', payload: { turn_id: turnId, model } })
    let turnMs = 0
    for (let response = 0; response < responses; response += 1) {
      const step = between(20, 140) * 1000
      cursor += step
      turnMs += step
      const input = between(40_000, 190_000)
      const cached = Math.floor(input * (0.78 + random() * 0.17))
      const output = between(600, 6_500)
      text += line({
        timestamp: new Date(cursor).toISOString(),
        type: 'token_usage_record',
        payload: {
          response_id: `${turnId}-r${response}`,
          turn_id: turnId,
          usage: {
            input_tokens: input,
            cached_input_tokens: cached,
            cache_write_input_tokens: 0,
            output_tokens: output,
            reasoning_output_tokens: Math.floor(output * 0.3),
            total_tokens: input + output,
          },
        },
      })
    }
    text += line({
      timestamp: new Date(cursor).toISOString(),
      type: 'event_msg',
      payload: { type: 'task_complete', turn_id: turnId, duration_ms: turnMs },
    })
    cursor += between(1, 12) * 60 * 1000
  }
  const stamp = new Date(first)
  const folder = path.join(outDir, 'codex', 'sessions', String(stamp.getUTCFullYear()), pad(stamp.getUTCMonth() + 1), pad(stamp.getUTCDate()))
  mkdirSync(folder, { recursive: true })
  writeFileSync(path.join(folder, `rollout-${sessionId}.jsonl`), text, 'utf8')
}

function claudeSession(dayIndex) {
  const sessionId = nextId('demo-claude')
  const dayBase = now - dayIndex * 24 * 60 * 60 * 1000
  let cursor = dayBase - between(60, 480) * 60 * 1000
  const messages = between(2, 3)
  let text = ''
  let turnMs = 0
  for (let index = 0; index < messages; index += 1) {
    const step = between(30, 240) * 1000
    cursor += step
    turnMs += step
    text += line({
      type: 'assistant',
      sessionId,
      timestamp: new Date(cursor).toISOString(),
      message: {
        id: `${sessionId}-m${index}`,
        model: claudeModels[between(0, claudeModels.length - 1)],
        usage: {
          input_tokens: between(300, 3_000),
          output_tokens: between(400, 5_000),
          cache_read_input_tokens: between(20_000, 140_000),
          cache_creation_input_tokens: between(1_000, 15_000),
        },
      },
    })
    // 每三条回复收一个轮次，写入耗时记录。
    if (index % 3 === 2 || index === messages - 1) {
      text += line({
        type: 'system',
        subtype: 'turn_duration',
        sessionId,
        uuid: `${sessionId}-d${index}`,
        timestamp: new Date(cursor).toISOString(),
        durationMs: turnMs,
      })
      turnMs = 0
    }
  }
  writeFileSync(path.join(outDir, 'claude', 'projects', 'demo-workspace', `${sessionId}.jsonl`), text, 'utf8')
}

// Grok 只有目录证据、没有仓库地址，用量会进入「待归属」，并以目录名显示，用来演示归属流程。
const grokWorkspaces = ['D:/side/notes-cli', 'D:/side/rust-kata', 'D:/scratch/chart-lab']
function grokSession(cwd, dayIndex) {
  const sessionId = nextId('demo-grok')
  const dayBase = now - dayIndex * 24 * 60 * 60 * 1000
  let cursor = dayBase - between(dayIndex === 0 ? 120 : 40, 500) * 60 * 1000
  const startedAt = new Date(cursor).toISOString()
  const folder = path.join(outDir, 'grok', sessionId)
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    path.join(folder, 'summary.json'),
    `${JSON.stringify({ info: { id: sessionId, cwd }, created_at: startedAt })}\n`,
    'utf8',
  )
  let text = ''
  const turns = between(2, 5)
  for (let turn = 0; turn < turns; turn += 1) {
    const elapsed = between(25, 180) * 1000
    cursor += elapsed
    const input = between(30_000, 120_000)
    text += line({
      timestamp: new Date(cursor).toISOString(),
      params: {
        sessionId,
        update: {
          sessionUpdate: 'turn_completed',
          prompt_id: `${sessionId}-p${turn}`,
          elapsed_ms: elapsed,
          usage: {
            inputTokens: input,
            outputTokens: between(500, 5_000),
            cachedReadTokens: Math.floor(input * 0.8),
            cacheCreationTokens: 0,
            modelUsage: undefined,
          },
        },
      },
      _meta: { eventId: `${sessionId}-e${turn}`, agentTimestampMs: cursor },
    })
    cursor += between(1, 8) * 60 * 1000
  }
  writeFileSync(path.join(folder, 'updates.jsonl'), text, 'utf8')
}

const totalWeight = projects.reduce((sum, project) => sum + project.weight, 0)
for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
  // 周中多、周末少，让趋势图有起伏。
  const sessionsToday = between(2, 5) + (dayIndex === 0 ? 1 : 0)
  for (let session = 0; session < sessionsToday; session += 1) {
    let pick = random() * totalWeight
    const project = projects.find((candidate) => {
      pick -= candidate.weight
      return pick <= 0
    })
    codexSession(project ?? projects[0], dayIndex)
  }
  if (dayIndex === 0 || dayIndex === 1 || dayIndex === 3) {
    claudeSession(dayIndex)
  }
  if (dayIndex <= 6 && dayIndex % 2 === 0) {
    grokSession(grokWorkspaces[(dayIndex / 2) % grokWorkspaces.length], dayIndex)
  }
}

console.log(`演示数据已生成：${outDir}`)
