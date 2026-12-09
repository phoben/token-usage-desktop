# 工具来源适配器（Tool Source Adapter）

面向主进程采集链路的**可执行契约**。产品范围与验收以 [`docs/PRD.md`](../../../docs/PRD.md) 为准；术语以 [`CONTEXT.md`](../../../CONTEXT.md) 为准；落盘与进程边界以 [`docs/project-structure.md`](../../../docs/project-structure.md) 为准。

数据库写入、会话标题、耗时与排除目录规则同时受 [`sqlite-ledger.md`](./sqlite-ledger.md) 约束。**新增或修改适配器前必须通读本文与 `sqlite-ledger.md`。**

---

## 1. 适用范围 / 触发条件

在以下任一情况适用本文：

- 接入**新的编码 Agent 或同类本地工具**（新的日志根目录、新的 jsonl/json 形态）
- 现有工具（Codex、Claude Code）的**日志格式版本升级**，导致解析口径变化
- 调整「发现 → 解析 → 入账 → 归属 → 报表」任一环节的**业务语义**（不仅是修 bug）
- 为设置页、托盘或来源状态增加**新 `toolId`**

不在本文范围、需另开评审的事项：

- 仅改 UI 展示、不改采集（见 `.trellis/spec/frontend/`）
- 引入 PRD 未列出的云同步、登录、远程 API 拉用量
- 替换 Electron / SQLite 技术栈

---

## 2. 产品边界（ agent 必须内化）

| 原则 | 含义 |
| --- | --- |
| **只读来源** | 适配器只读用户目录下的工具日志，不写回来源，不删改来源文件 |
| **内置工具** | 生产注册以 `production-allowlist.ts` 的 `PRODUCTION_TOOL_ALLOWLIST` 为准（当前：**Codex**、**Claude Code**、**Grok Build**、**Antigravity**）。各工具只统计其本地来源写入的用量 |
| **统计字段** | 入账的是 **Token 分量**（未缓存输入、缓存读、缓存写、输出）及可选 **轮次耗时**；缺字段标 `unknown` / `unsupported`，**禁止当 0** |
| **隐私** | 可入库：用量整数、模型名、会话一句标题、仓库元数据、工作目录标签。**禁止**入库：完整用户提示、助手正文、环境块全文、凭证、API Key |
| **统计日** | 每条 `CanonicalEvent.occurredAt` 按 **Windows 当前时区** 归日；**长会话跨多日时，用量按各次调用发生日拆分**（不是按会话创建日整段归入一天） |
| **归属** | 有 **`repository_url` 证据** 的可合并为 `phoben/repo` 项目；仅路径、无仓库身份 → **待归属** |
| **隔离** | 正式库与 `pnpm dev` 使用不同 `userData`（`env-setup.ts` 对未打包追加 `-dev`） |

### 2.1 生产准入（硬门禁）

**无法从本地只读来源稳定提供 PRD 要求的入账 Token 分量时，不得接入生产采集。** 这与 PRD 非目标（首版不接入 Cursor 等、不做云端用量 API）一致。

代码层强制：

1. `PRODUCTION_TOOL_ALLOWLIST`（`src/main/services/ingestion/production-allowlist.ts`）列出**唯一**允许运行的生产 `toolId`。
2. `production-registry.ts` 必须通过 `finalizeProductionAdapters(...)` 导出 `productionAdapters`；向数组加入未准入适配器会在**进程启动时抛错**。
3. 准入前可以保留 `sources/<tool>/` 实现与单测，但**不得**注册进 `productionAdapters`、不得 bump 后当作已支持工具验收。

**准入条件（须全部满足后再改 allowlist）：**

| 条件 | 说明 |
| --- | --- |
| 本地落盘 | Windows 当前用户下，存在可重复读写的日志/存储，**不依赖**联网 API、账号额度池或用户自建 hook 侧车 |
| 逐事件用量 | 单次模型调用（或工具契约认可的等价粒度）能映射 `CanonicalEvent.usage` 四分量；缺项标 `unknown` / `unsupported`，**禁止**用上下文占用、累计 thread 总量、工具输出正文里的样例字段冒充 |
| 时间与幂等 | 稳定的 `occurredAt` 与 `eventKey`；复扫不重计 |
| 产品确认 | PRD / 蓝图已把该工具纳入范围（非目标列表中移除或 v2 明确排期） |

未准入示例：**Cursor**（IDE `state.vscdb` 与 CLI `store.db` 在 2025-12 实测无稳定逐轮 billing 用量；账号 API 不符合离线只读来源边界）——实现可留在 `sources/cursor/`，**不在** allowlist 中。

---

## 3. 架构总览

```text
┌─────────────────────────────────────────────────────────────────┐
│  Electron 主进程（窗口线程）                                        │
│  IPC：report / settings.readSources / export …                    │
│  ledger-host ──Worker 消息──► ledger-worker（唯一 SQLite 写连接）   │
└───────────────────────────────┬─────────────────────────────────┘
                                │
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
 parse-worker（按需）                          startIngestion()
 逐行解析大文件 jsonl                          session-scan 扫文件
        │                                               │
        └──────────── parseSessionFile ─────────────────┘
                                │
                    applyEvents → applyAttribution
                    rememberSession → turn_durations
                                │
                         ledger.sqlite (WAL)
```

**硬性边界：**

- **只有一个** ledger worker 持有 `ledger.sqlite` 写连接；窗口进程不得再开第二个写库。
- **Renderer** 不得接触日志路径、SQL 或原始 jsonl；只通过 `preload` 契约查询聚合结果。
- 解析可在 **parse-worker** 中执行，结果回传 worker 再事务写入。

关键模块路径：

| 职责 | 路径 |
| --- | --- |
| 适配器类型与注册 | `src/main/services/ingestion/types.ts`, `production-allowlist.ts`, `production-registry.ts` |
| 扫描与检查点 | `session-scan.ts`, `source-file-store.ts`, `parser-version.ts` |
| 入账幂等 | `src/main/services/usage/apply.ts` |
| 归属 | `attribution.ts`, `apply-attribution.ts`, `assignment-store.ts` |
| 报表聚合 | `load-report.ts`, `report.ts` |
| 来源状态 | `read-source-status.ts` |
| 生产适配器 | `sources/codex/`, `sources/claude/` |
| 测试用假工具 | `sources/fixture-tool/adapter.ts`（**不得**注册进 `productionAdapters`） |

---

## 4. 核心契约：`SourceAdapter`

定义见 `ingestion/types.ts`。实现一个工具 = 实现一个（或工厂创建的）`SourceAdapter` 并注册。

### 4.1 `ToolDescriptor`

```ts
readonly toolId: string        // 全库唯一，如 'codex' | 'claude-code' | 'grok' | 'antigravity'
readonly displayName: string  // 设置页、筛选器展示名
readonly iconKey: string       // renderer 查 agent-icons / SVG，见 §10
readonly platforms: readonly string[]  // 首版仅 'win32'
readonly durationCapability: 'recorded-turn' | 'unsupported'
readonly accountingNote?: string // 可选：设置页来源列表与导出 Excel「汇总」页展示的统计口径说明
```

### 4.2 `discover(): readonly Discovery[]`

回答「本机当前用户下，该工具来源是否可读」。

| `readability` | 含义 |
| --- | --- |
| `readable` | 目录存在且可读，可开始扫描 |
| `not-found` | 未安装或未产生日志目录 |
| `denied` | 权限不足 |
| `unsupported` | 格式/版本不在支持范围 |

`diagnostic` 为**面向用户**的短说明（可出现在设置 · 数据来源），**不得**包含会话路径、提示正文。

### 4.3 两种采集模式（实现时必须满足其一）

**A. 文件扫描模式（生产路径，Codex / Claude 现用）**

同时实现：

- `listSessionFiles(): readonly ListedSessionFile[]` — 列出候选会话文件（含 `path`, `size`, `mtimeMs`）
- `parseSessionFile(filePath): Promise<ParsedSessionFile>` — 解析**单个**文件

当 `productionAdapters` 中**每个**适配器都提供上述两个方法时，`startIngestion` 走 `startFileIngestion`（见 `ingest.ts`）。

**B. 批处理模式（遗留 / 极简假工具）**

仅实现 `readBatch(sourceId, cursor): ReadBatch`，返回 `{ events, evidence?, cursor, done }`。

用于 `ingest.test.ts` 等；**新工具优先用模式 A**，与 PRD 的「按文件增量、今日优先」一致。

### 4.4 `ParsedSessionFile` 字段

```ts
{
  events: CanonicalEvent[]           // 必填，可为空数组
  evidence: EventEvidence[]          // 与 events 对齐的归属证据（可多于 0）
  durations?: CanonicalTurnDuration[] // 仅当 durationCapability === 'recorded-turn'
  session?: SessionStamp | null      // 会话层：key、startedAt、一句标题
}
```

---

## 5. 规范化事件：`CanonicalEvent`

```ts
{
  toolId: string
  sourceId: string      // 同一工具下的来源分区，如 'codex-sessions'
  eventKey: string      // 工具内唯一，稳定；用于幂等 PRIMARY KEY 之一
  occurredAt: string    // ISO 8601，发生时刻
  model: string | null
  revision: number | null  // 同 eventKey 更新时递增；见 §6
  usage: {
    uncachedInput: Metric
    cacheRead: Metric
    cacheWrite: Metric
    output: Metric
  }
}
```

`Metric` 为 `known(number) | unknown | unsupported`（`usage/metric.ts`）。

### 5.1 主键与幂等

数据库主键：`(tool_id, source_id, event_key)`。

`applyEvents` 规则：

- 不存在 → `insert`
- 已存在且 `incoming.revision > existing.revision` → `replace`
- 否则 → `ignore`（**复扫不重计**）

**eventKey 设计原则：**

- 优先使用来源日志里的**稳定响应 ID**（如 Codex `response_id`）
- 无稳定 ID 时可用「序号 + 时间」等，但须在测试中证明复扫不产生第二条
- **禁止**用会随复扫变化的随机值

### 5.2 发生时间 `occurredAt`

必须对应该次 Token 消耗的**真实时间**，用于：

- 统计日划分（`statDay` / `dayOf`）
- 今日用量、趋势图、Excel 快照

不得用「文件 mtime」或「会话开始时间」替代单次调用的发生时间。

### 5.3 双计数与累计字段（Codex 教训）

- **只入账「单次调用」用量**（如 `token_usage_record`）
- **忽略**线程/会话级累计（`thread_token_usage`、`total_token_usage` 等）
- 镜像字段（如 `last_token_usage` 与独立 record）只计一处

新工具对接时，必须用**真实或脱敏样本**写清「计哪一行、忽略哪一行」，并加回归测试。

---

## 6. 文件扫描、检查点与解析版本

### 6.1 检查点表 `source_files`

对每个 `(tool_id, path_hash)` 记录：

- `size_bytes`, `mtime_ms`, `parser_version`, `complete`

`path_hash = sha256(resolve(filePath))`（`sessionPathHash`）。

**跳过扫描**当且仅当：检查点存在、`complete`、`parser_version` 与当前一致、size/mtime 未变。

### 6.2 何时 bump `sessionParserVersion`

文件：`parser-version.ts`（与 `sqlite-ledger.md` 中 `sessionParserVersion` 同步说明）。

当以下任一变化时 **必须 +1**：

- 从同一份日志读出的 **event 条数或 usage 分量** 规则变化
- 会话标题提取规则变化
- 归属证据（cwd/git）提取变化

效果：所有不匹配版本的检查点文件会被**整文件重读**；**不要求**用户删库。

### 6.3 扫描顺序

`orderSessionFiles`：**统计日上「今天」的文件优先**，再历史（与 PRD「今日先出」一致）。

### 6.4 排除目录

`readExcludedDirectories(userData)`；扫描前用 `isExcludedSession` 跳过。排除**不删除**已入账事件；报表层按 PRD 隐藏并给出 `omittedWorkspaces` 说明。

### 6.5 写入事务

每个文件解析后，在 `commit` 回调内：

1. 分批 `applyEvents`
2. `attribute(evidence)` → `applyAttribution`
3. `rememberSession` → `writeEventSessions`
4. `applyTurnDurations`（若适用）
5. 最后 `checkpoints.save(..., complete: true)`
6. `afterWrite` 可触发 WAL passive checkpoint

归属/会话写入失败**不回滚**已写入的 usage（见 `session-scan.ts` 注释）；但应尽量避免抛错，解析应健壮。

---

## 7. 工作区证据与项目归属

### 7.1 `WorkspaceEvidence`

```ts
{
  directoryKey: string   // 稳定哈希，标识工作目录
  label: string          // 展示用路径或短名
  repoId: string | null  // 由 canonical repository_url 哈希；无则 null
  profile?: RepositoryProfile | null  // owner/repo、分支、作者等
}
```

**项目合并**（`mergeByRepository` / `projectForNewRecord`）：

- 有 `repoId` → `projectId = repo:${repoId}`，显示名一般为 `owner/repo`
- 无 `repoId` → 事件留在**待归属**，不伪造项目

**禁止**仅靠聊天内容里的仓库名字符串归属；须有日志中的 **git 远程 URL 证据**（与 PRD US-02 一致）。

### 7.2 `EventEvidence`

每条 event 可附带一条 evidence（`toolId, sourceId, eventKey` 对齐）。`applyAttribution` 会：

- `writeWorkspace` / `publishDirectoryLabel`
- `ensureProject` + `addDirectory` + `assignIfUnassigned`

### 7.3 会话层 `SessionStamp`

- `sessionKey = sha256('session' + toolId + nativeSessionId)`（`session-identity.ts`）
- `title`：从**第一条真实用户消息**提取，跳过 `<environment_context>` 等（Claude/Codex 已有规则）
- 标题为空不覆盖已有非空标题（迁移 `0008` 规则）

报表按 **sessionKey** 分组展示；用量仍按 **occurredAt** 归日。

---

## 8. 耗时（可选）

| `durationCapability` | 适配器义务 |
| --- | --- |
| `recorded-turn` | 在 `ParsedSessionFile.durations` 提供 `CanonicalTurnDuration`；状态 `known` / `unknown` / `unsupported` |
| `unsupported` | 不提供或始终空数组；报表显示耗时缺口，不写 0 |

耗时与 Token **独立表**（`turn_durations`）；对齐键与 `tool_id, source_id, turn_key` 相关，见 `turn-duration.ts` 与各工具 `duration.ts`。

---

## 9. 运行时注册与 IPC

### 9.1 注册进生产环境

1. 在 `src/main/services/ingestion/sources/<tool>/` 实现适配器
2. 确认满足 **§2.1 生产准入**（本地可入账 token；产品范围已更新）
3. 将 `toolId` 加入 `production-allowlist.ts` 的 `PRODUCTION_TOOL_ALLOWLIST`
4. 在 `production-registry.ts` 的 `finalizeProductionAdapters([...])` 参数列表中**新增**工厂调用
5. **不要**把 `fixture-tool` 加入生产注册（`ingest.test.ts` / `production-allowlist.test.ts` 已断言）

环境变量（便于本机调试）：

- `TOKEN_USAGE_CODEX_HOME`
- `TOKEN_USAGE_CLAUDE_HOME`
- `TOKEN_USAGE_GROK_HOME`（默认 `~/.grok/sessions`）
- `TOKEN_USAGE_ANTIGRAVITY_HOME`（可选；支持单路径或 `path.delimiter` 分隔多路径，覆盖默认三目录）
- Cursor 相关变量仅在未来准入后使用：`TOKEN_USAGE_CURSOR_HOME`、`TOKEN_USAGE_CURSOR_DOT_HOME`

新工具可沿用「`TOKEN_USAGE_<TOOL>_HOME`」模式，须在本文 §12 测试里说明。

### 9.2 来源状态 IPC

`scan.readSources` → `readToolSourceStatuses(adapters, checkpointStore, { excludedDirectories })`。

设置页展示每条 `ToolSourceStatus`（`shared/contracts/source-status.ts`）。新工具自动出现在列表中，只要已注册且 IPC 正常。

### 9.3 活动与刷新

- Worker 通过 `activity` / `updated` 通知主进程
- 窗口 **隐藏** 时不刷新 renderer 查询（`refresh-visibility.ts`），但托盘采集间隔仍运行（PRD）
- 用户重新显示窗口时应看到新入账数据

---

## 10. Renderer 图标（`iconKey`）

适配器在 `ToolDescriptor.iconKey` 声明**稳定资源键**；主进程只通过报表 / 来源状态契约把该键传到 renderer，**不传**文件路径、远程 URL 或 SVG 正文。

### 10.1 资源落点

| 类型 | 路径 | 说明 |
| --- | --- | --- |
| 彩色 PNG 套装 | `src/renderer/assets/agent-icons/<iconKey>.png` | 自 [stablyai/orca](https://github.com/stablyai/orca) `src/shared/agent-icons/` 同步（MIT）；说明见同目录 `ATTRIBUTION.md` |
| 矢量覆盖 | `src/renderer/assets/claude-code-icon.svg`、`codex-icon.svg` | Claude 星芒、Codex 渐变；在 `agent-icon-assets.ts` 的 `svgIconUrls` 注册，**优先于** 同名 PNG |
| 测试假工具 | `src/renderer/assets/tool-icons/fixture-tool.svg` | 仅 `fixture-tool` 等非生产键 |

新增生产工具时：

1. 在 `descriptor.iconKey` 填写键名（可与 `toolId` 相同，也可固定别名，如 `toolId: 'claude-code'` → `iconKey: 'claude'`）。
2. 若 Orca 套装中已有 `<iconKey>.png`，**无需新图**；Vite 会通过 glob 自动打包。
3. 若无现成 PNG，向 `agent-icons/` 增加 `<iconKey>.png`，或增加 SVG 并在 `agent-icon-assets.ts` 注册；第三方品牌须确认可随应用分发，并在 `ATTRIBUTION.md` 补来源。
4. 跑 `agent-icon-assets.test.ts`，对关键 `iconKey` 断言文件存在。

### 10.2 渲染层解析（勿在适配器实现）

| 模块 | 职责 |
| --- | --- |
| `renderer/features/usage-ledger/agent-icon-assets.ts` | `import.meta.glob` 索引 PNG；合并 SVG 覆盖；`resolveAgentIconUrl` / `hasAgentIcon` |
| `renderer/features/usage-ledger/tool-icon.ts` | `normalizeToolIconKey(iconKey)` — 有资源返回键，否则 `null` |
| `renderer/features/usage-ledger/icons.tsx` | `ToolGlyph({ iconKey, label?, size? })` |
| `present-report.ts` | 账本行 `toolIcon` 经 `normalizeToolIconKey(descriptor.iconKey)` |
| 概览 / 趋势 / 设置 / 回填卡片 | 同样经 `normalizeToolIconKey`；**禁止**再维护 `codex \| claude \| …` 硬编码白名单 |

`iconKey` 无对应资源时：**不显示图标**，统计与导出仍须正确（不得因缺图标抛错）。

### 10.3 禁止事项

- 适配器或 IPC 返回图标路径、远程 favicon、内联 SVG
- 在 renderer 运行时请求 `google.com/s2/favicons` 等外链
- 把图标文件放进 `resources/` 却未在 `agent-icon-assets.ts` 或 Vite 可解析路径注册（renderer 读不到）

### 10.4 导出与其它 UI

| 项 | 位置 |
| --- | --- |
| 筛选器工具列表 | 来自报表 `tools`，一般无需硬编码 |
| Excel 明细 | `write-workbook.ts`；导出不含图标列 |
| 来源状态（设置） | `shared/contracts/source-status.ts` 的 `iconKey` 与 descriptor 一致 |

---

## 11. 参考实现差异（便于照葫芦画瓢）

### 11.1 Codex

- 根目录：`~/.codex`（可覆盖）
- 子目录：`sessions`, `archived_sessions`
- 格式：jsonl，`session_meta` + `token_usage_record` 等
- 身份：`sources/codex/identity.ts`（`repository_url`, `cwd`）
- 测试：`parse.test.ts`, `identity.test.ts`, `duration.test.ts`, `live.test.ts`, `reconcile.test.ts`

### 11.2 Claude Code

- 根目录：`~/.claude/projects` 下 jsonl
- `discover` / 旧 `readBatch` 仍保留；生产扫描走 `listSessionFiles` + `parseSessionFile`
- 测试：`parse.test.ts`, `fault.test.ts`, `reconcile.test.ts`, `duration.test.ts`

### 11.3 Fixture Tool

- 仅用于注册表、故障隔离测试；`iconKey: 'fixture-tool'`，图标 `src/renderer/assets/tool-icons/fixture-tool.svg`（未进 Orca PNG 套装时由 `agent-icon-assets` 扩展或单独注册）

### 11.4 Grok Build

- 根目录：`~/.grok/sessions`（可覆盖 `TOKEN_USAGE_GROK_HOME`）
- 扫描：各工作区目录下 `*/updates.jsonl`
- 计入：`sessionUpdate === turn_completed` 的 **整轮**用量（`usage.modelUsage`）；**忽略** `usage.json` 会话累计、以及 `_meta.totalTokens` 中间态
- `eventKey`：`_meta.eventId` 或 `prompt_id`，加模型后缀
- `occurredAt`：`_meta.agentTimestampMs`
- 归属：`summary.json` 的 `info.cwd`
- 测试：`sources/grok/parse.test.ts`

### 11.5 Cursor（**未注册生产**，仅供日后准入参考）

- **状态**：不在 `PRODUCTION_TOOL_ALLOWLIST`；`production-registry.ts` 中适配器工厂已注释。恢复前须满足 §2.1 并更新 PRD。
- **IDE**：`%APPDATA%\Cursor\User\globalStorage\state.vscdb`（`TOKEN_USAGE_CURSOR_HOME`）
- **CLI / ACP**：`%USERPROFILE%\.cursor\acp-sessions\<sessionId>\store.db`；独立 CLI 还会在 `\.cursor\chats\<md5(cwd)>\<chatId>\store.db`（`TOKEN_USAGE_CURSOR_DOT_HOME`）
- IDE 扫描：`state.vscdb` 单文件；mtime 变化整库重解析
- IDE 计入：`bubbleId:{composerId}:{bubbleId}` 且 `type === 2`、非零 `tokenCount`
- CLI 扫描：每个 `store.db` 单独列入 `listSessionFiles`；从 `meta` 行 `0`（hex JSON）取 `latestRootBlobId`，沿 protobuf 根上的 `root_prompt_messages_json` 读取模型上下文 JSON
- CLI 计入：仅当 **assistant 提示 JSON** 自带 `usage`（如 `input_tokens` / `cache_read_input_tokens`）且能配对 `providerOptions.cursor.requestId`；`turn_timings.timestamp_ms` 或会话 `createdAt` 供 `occurredAt`
- CLI 缺口：**Cursor Agent 2026-10~12 实测不在 store 持久化逐轮 billing 用量**（`turn_ended` 只出现在实时流/hooks）；`token_details.used_tokens` 仅是上下文占用快照，**禁止**当入账用量。未写入 `usage` 的 CLI 会话在账本中仍为空
- 缓存分量：IDE 气泡通常无缓存拆分 → unsupported；CLI 若 usage 含 cache 字段则按量计入
- 归属：IDE 用 composer 工作区；CLI/ACP 用 `meta.json` / 侧车 `cwd`
- 测试：`sources/cursor/parse-prompt-usage.test.ts`；IDE 依赖本机 `state.vscdb` 时可人工验收

### 11.6 Antigravity

- **根目录（默认三处同构且零重叠）**：
  - `%USERPROFILE%\.gemini\antigravity-cli`（独立 CLI）
  - `%APPDATA%\orca\agy-sessions\<hash>`（Orca 托管 `agy` 会话）
  - `%USERPROFILE%\.gemini\antigravity`（桌面端 App / IDE）
  - 环境变量覆盖：`TOKEN_USAGE_ANTIGRAVITY_HOME`（支持单路径或 `path.delimiter` 分隔多目录）
- **扫描**：各目录内 `brain/<uuid>/.system_generated/logs/transcript.jsonl`（平面实时追加，适配 `source_files` 检查点，避免 WAL 延迟盲区）
- **计入**：含有效用量整数与 `created_at` 的模型调用行（含 `PLANNER_RESPONSE`、`CHECKPOINT`）；`input_tokens` 实证为未缓存输入（`uncachedInput`），`cache_read_tokens` 为 `cacheRead`，`output_tokens` 为 `output`；无写入缓存字段时记 `unsupportedMetric`（不伪造 0）
- **`eventKey`**：`sha256('antigravity-step\0' + conversationId + '\0' + stepIndex)`
- **归属与耗时**：单次只读打开同根伴生 `conversations/<uuid>.db`（`{ readonly: true, timeout: 1000 }`），从 `trajectory_metadata_blob`（`id = 'main'`）提取百分号解码后的 `file://` 工作区路径与 `git_origin_url`（SCP `git@host:owner/repo.git` 先转为 `ssh://`，与 `codex/identity.ts` 同哈希）；从 `steps` 表（`idx`, `step_type`, `metadata` 时间戳，绝不读正文负载）按 `step_type = 14`（`USER_INPUT`）切分轮次计算 `max(t8) - min(t1)`，缺失 `.db` 时降级 `unknownMetric`
- **口径说明**：`accountingNote` 明确提示缓存写入为不适用、耗时按步级起止时间差推算可能包含审批等待或中断时间
- **测试**：`sources/antigravity/{parse,identity,duration,fault,reconcile}.test.ts` 与 `tests/fixtures/antigravity/sanitized-transcript.jsonl`

---

## 12. 测试策略（必须全部规划）

### 12.1 单元测试（适配器目录内）

| 类型 | 目的 |
| --- | --- |
| **parse.test.ts** | 脱敏/fixture jsonl → 期望 events 条数、分量、eventKey |
| **identity.test.ts** | 仓库 URL 规范化、`repoId` 稳定、路径身份 |
| **duration.test.ts** | 耗时解析与缺口态 |
| **fault.test.ts** | 坏行、缺字段、截断文件不污染库 |
| **reconcile.test.ts** | 固定样本多次 ingest → inserted/replaced/ignored 符合预期 |

### 12.2 集成测试

| 命令 / 文件 | 覆盖 |
| --- | --- |
| `pnpm test` → `ingest.test.ts`, `production-allowlist.test.ts` | 注册表与准入门禁、今日优先、单源失败不挡另一源 |
| `session-scan.test.ts` | 检查点、mtime/size 变化、解析版本升级 |
| `refresh.test.ts` | 间隔扫描、append 不重计 |
| `read-source-status.test.ts` | 设置页状态文案与 tone |
| `report.test.ts` | 归属、排除目录、待归属、统计日 |
| `pnpm test:db` | 迁移与表结构（改编解析一般不需 migr，改编会话含义可能要） |

### 12.3 真机/活样本（交付前）

- **live.test.ts**（若存在）：只对**本机路径**运行，CI 可跳过；用于发布前人工或可选流水线
- 用真实目录复扫：**新增条数为 0**（除非故意改了 parser version）
- 与外部对账工具或手工 Excel 抽样对比四项 Token

### 12.4 夹具与脱敏

- 固定样本放 `tests/fixtures/<tool>/` 或 `src/.../*.test.ts` 内嵌
- **禁止**把本机真实会话提交进 Git
- 夹具只保留：用量整数、公共模型名、合成 eventKey、哈希后的路径

---

## 13. 新工具接入检查清单（按顺序）

1. **PRD / 蓝图**：确认产品要支持该工具；更新 `docs/PRD.md` / `docs/蓝图.md` 若扩大范围  
2. **侦察**：确认 Windows 当前用户日志路径、文件命名、编码、轮转方式  
3. **解析设计**：写清 eventKey、occurredAt、四分量、累计字段取舍  
4. **归属设计**：如何得到 `repository_url` 或等价证据；无证据时的待归属行为  
5. **实现** `sources/<tool>/adapter.ts` + `parse.ts`（+ `identity.ts` / `duration.ts`）  
6. **准入** §2.1：更新 `PRODUCTION_TOOL_ALLOWLIST` + `production-registry.ts`（`finalizeProductionAdapters`）  
7. **图标**：设置 `descriptor.iconKey`；确认 `agent-icons/<iconKey>.png` 或 §10 矢量覆盖存在（§10）  
8. **测试**（§12）全部通过；必要时 bump `sessionParserVersion`  
9. **来源状态**：`discover` 与 `read-source-status` 语义正确  
10. **文档**：在本文 §11 增加一小节「参考实现」；`CONTEXT.md` 若新增术语则补充  
11. **验收**：按 PRD 采集与对账表（复扫 0 增量、缺字段不伪装 0、今日可见性等）

---

## 14. 正确 vs 错误

### 错误

```ts
// 把累计 thread 总量当单次事件入账
book(thread_token_usage.total)

// 用文件 mtime 当作 occurredAt
occurredAt: new Date(file.mtimeMs).toISOString()

// 在适配器里写 SQLite
db.prepare('INSERT INTO usage_events ...')

// 把完整 user prompt 写入 session title 以外的列或日志
title: fullUserMessage

// 未 bump parserVersion 就改变 parse 输出
```

### 正确

```ts
// 单次 token_usage_record → CanonicalEvent，稳定 response_id 作 eventKey
// occurredAt 取自记录时间字段
// 证据：session_meta.git.repository_url + cwd → WorkspaceEvidence
// 解析语义变化 → sessionParserVersion += 1
// 写库仅在 ledger-worker 的 ingest 链路
```

---

## 15. 与报表/用户体验的常见误解（对接时写进测试说明）

| 现象 | 原因 |
| --- | --- |
| 长会话只在「今天」出现一行 | 筛选「今日」时，只展示**今天有用量**的会话；数字是今日分段，不是整段会话累计 |
| 同项目多工作区只显示部分 | 当前日期范围内**没有事件**的工作区不会出现在表里 |
| Orca 主 bot 里提到某仓库 | cwd 在 bot 目录，**无** `repository_url` → **不会**归入该仓库项目 |
| Cursor Agent / CLI 对话无用量 | IDE 气泡未写入 `state.vscdb`，或 CLI `store.db` 未在 JSON 落 `usage`（当前主流行为）；与「未安装 Cursor」不同 |
| Grok 仅在 Cursor 里用、未落 `~/.grok/sessions` | 不会进 Grok 适配器；若 Cursor 气泡也未写入则双边都缺 |

---

## 16. 相关文档索引

| 文档 | 用途 |
| --- | --- |
| [`docs/PRD.md`](../../../docs/PRD.md) | 行为与验收 |
| [`CONTEXT.md`](../../../CONTEXT.md) | 术语 |
| [`sqlite-ledger.md`](./sqlite-ledger.md) | 表、迁移、检查点标记文件 |
| [`tray.md`](./tray.md) | 托盘今日汇总走 worker query |
| [`../shared/index.md`](../shared/index.md) | 跨层契约风格 |
| [Agents.md](../../../Agents.md) | 仓库级禁区（Drizzle、鉴权等） |

---

**维护**：新增生产工具或变更解析 semver 时，更新 §11 与 §13，并同步 `sessionParserVersion` 说明。