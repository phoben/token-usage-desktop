# Antigravity CLI (`agy`) 适配器技术设计方案

状态：**已定稿（待最终规划审批后启动实施）**  
依据：[prd.md](prd.md) · [antigravity-cli-recon.md](research/antigravity-cli-recon.md) · `.trellis/spec/backend/tool-source-adapter.md`

---

## 1. 架构与模块边界

遵循 `docs/project-structure.md` 与 `tool-source-adapter.md` §3、§4 约定，新增适配器集中于 `src/main/services/ingestion/sources/antigravity/`，跨层只扩展显式 `accountingNote` 字段与工具有关清单，**零新增 npm 依赖**：

```text
src/main/services/ingestion/sources/antigravity/
  ├── paths.ts          # 解析 3 处默认目录及 TOKEN_USAGE_ANTIGRAVITY_HOME 覆盖、枚举 transcript.jsonl
  ├── parse.ts          # 流式逐行解析 transcript.jsonl -> CanonicalEvent[] + gaps + 首句标题 + 步模型索引
  ├── proto.ts          # 轻量只读 Protobuf wire 解析器（varint / length-delimited）
  ├── meta-db.ts        # 单次 readonly 打开 conversations/<uuid>.db 读取工作区元数据与步时间戳
  ├── identity.ts       # 解码 file:// URI + 规范化 https/ssh/SCP git_origin_url -> WorkspaceEvidence
  ├── duration.ts       # 按 USER_INPUT (step_type=14) 切分轮次并推算 durationMs + unknownMetric 降级
  ├── adapter.ts        # 组装 SourceAdapter (descriptor / discover / listSessionFiles / parseSessionFile)
  ├── parse.test.ts     # 用量解析、四分量口径、缺字段、坏行容错单测
  ├── identity.test.ts  # SCP/HTTPS/SSH URL 规范化、repoId 与 Codex 同构对齐、中文路径解码、容错单测
  ├── duration.test.ts  # 多轮/子代理单轮耗时推算、缺失 .db 降级 unknownMetric、单模型/混合模型归属
  ├── fault.test.ts     # 损坏行、缺伴生 DB、隔离故障测试
  └── reconcile.test.ts # 固定脱敏样本 + 多轮 append 复扫 0 增量 + 跨日/归属/耗时对账
```

**跨模块最小变更面**：
- `src/main/services/ingestion/types.ts`、`shared/contracts/source-status.ts`、`shared/contracts/usage-report.ts`：新增可选字段 `accountingNote?: string` 及对应 IPC 运行时校验。
- `src/main/services/ingestion/sources/{codex,claude,grok,antigravity}/adapter.ts`、`read-source-status.ts`、`src/main/services/usage/report.ts`：填充与透传各工具 `accountingNote`。
- `src/renderer/features/usage-ledger/SettingsDialog.tsx`：仅在 `SourceRow` 内展示 `accountingNote`（`LedgerTable.tsx` 保持不动）。
- `src/main/services/usage/export-snapshot.ts`、`write-workbook.ts`：在「汇总」工作表底部新增「工具统计口径说明」区块。
- `src/main/services/ingestion/production-allowlist.ts`、`production-registry.ts`：加入 `'antigravity'` 与 `createAntigravityAdapter(...)`。
- `src/main/services/ingestion/session-exclusion.ts`：补齐工作区排除目录的扩展判定。
- `src/renderer/features/usage-ledger/agent-icon-assets.test.ts`、`share-poster-svg.ts`：补齐 `antigravity` 资产断言与矢量回退路径。

---

## 2. 适配器契约与采集流程

### 2.1 `ToolDescriptor`

```ts
export const antigravityDescriptor = {
  toolId: 'antigravity',
  displayName: 'Antigravity',
  iconKey: 'antigravity',
  platforms: ['win32'],
  durationCapability: 'recorded-turn',
  accountingNote:
    'Token 取自本地 transcript.jsonl（含独立 CLI、Orca 托管及桌面端）；缓存写入未记录记为不适用；耗时按会话步级起止时间差推算，可能包含审批等待或中断时间。',
} as const
```

### 2.2 多目录发现与增量扫描（模式 A：文件扫描模式）

1. **默认扫描目录（全部三处同构根目录，会话 ID 零重合）**：
   - 独立 CLI：`%USERPROFILE%\.gemini\antigravity-cli`
   - Orca 托管 `agy` CLI：`%APPDATA%\orca\agy-sessions\*`（向下遍历一层 `<sessionHash>/brain/<conversationId>/.system_generated/logs/transcript.jsonl`）
   - Antigravity App / IDE：`%USERPROFILE%\.gemini\antigravity`
2. **环境覆盖变量 `TOKEN_USAGE_ANTIGRAVITY_HOME`**：
   - 若设置非空值（支持单路径或 `path.delimiter` 分隔多目录），严格只扫描覆盖目录；每个覆盖根目录按 `<root>/brain/<cid>/.system_generated/logs/transcript.jsonl` 扫描（若直接指向包含多个会话子目录的容器也可按配置支持）。
3. **多目录 `discover()` 状态聚合**：
   - 只要至少 1 个目标目录存在且可读 → 返回 `readability: 'readable'`；
   - 全部目标目录均不存在 → 返回 `readability: 'not-found'`；
   - 存在至少 1 个目标目录但全部不可读 → 返回 `readability: 'denied'`。
4. **`listSessionFiles()` 与实时刷新**：
   - 枚举全部非空 `transcript.jsonl`，携带 `path`、`size`、`mtimeMs`。由于 `transcript.jsonl` 每次模型调用即直接落盘更新 `size` 与 `mtimeMs`，完全兼容 `session-scan.ts` 的 `source_files` 检查点与今日优先排序，不受伴生 `.db` WAL 延迟影响。

### 2.3 `parseSessionFile(filePath)` 单文件解析与伴生 DB 单次只读

1. 从路径解析 `conversationId`（若结构非标准则回退 `sha256(resolve(filePath))`）及同根伴生数据库路径 `<root>/conversations/<cid>.db`。
2. 流式逐行读取 `transcript.jsonl`（`forEachLine`）：
   - 构造 `CanonicalEvent[]` 与步序到模型映射（`Map<number, string>`）；
   - 提取首条 `source === 'USER_EXPLICIT' && type === 'USER_INPUT'` 的首句标题（经 `titleFromMessageText` 规则过滤 `<environment_context>` 及 `<...>` 开头包装行，折叠空白并截断至 80 代码点加 `…`）。
3. 若 `<root>/conversations/<cid>.db` 存在且可读，**单次**只读打开（`new Database(dbPath, { readonly: true, fileMustExist: true, timeout: 1000 })`，在 `finally` 中关闭）：
   - 查询 1：`SELECT data FROM trajectory_metadata_blob WHERE id = 'main'` → 仅解析工作区 URI、`git_origin_url`、`branch`（`identity.ts`）。
   - 查询 2：`SELECT idx, step_type, metadata FROM steps ORDER BY idx` → 仅用 `proto.ts` 解码外层时间戳字段 `f1`（创建）与 `f8`（完成，缺 `f8` 回退 `f7`/`f32`），**不读取** `step_payload`、用户提问或模型回复。
   - 若 `.db` 打开或查询任一环节异常（锁冲突、缺失、损坏），安全降级为 `meta = null` 与 `stepTimings = []`，绝不丢失已解析出的 `CanonicalEvent[]`。
4. 调用 `duration.ts` 结合 `stepTimings`、步模型映射及 `events.length > 0` 生成 `CanonicalTurnDuration[]`；调用 `resolveSessionStamp` 与对齐 `EventEvidence[]` 一并返回。

---

## 3. Token 口径、耗时推算与归属规则

### 3.1 Token 四分量与幂等键

| 字段 | 来源与映射 | 边界处理 |
| --- | --- | --- |
| `uncachedInput` | `input_tokens`（非负整数） | 实证不含缓存读，直接 `known(n)`；非整数/负值记缺口跳过 |
| `cacheRead` | `cache_read_tokens` | 非负整数记 `known(n)`；未提供记 `unsupportedMetric` |
| `cacheWrite` | 可选 `cache_write_tokens` / `cache_creation_tokens` | 存在非负整数记 `known(n)`；未提供记 `unsupportedMetric`（绝不写 `0`） |
| `output` | `output_tokens` | 非负整数记 `known(n)` |
| `occurredAt` | `created_at`（ISO 8601） | 校验 `Date.parse`，非法则计 `gaps += 1` 并跳过（禁用文件 `mtimeMs`） |
| `model` | 行内 `model` | 校验安全字符集，缺省（如 `CHECKPOINT`）记 `null` |
| `eventKey` | `sha256('antigravity-step\0' + conversationId + '\0' + stepIndex)` | 无原始 UUID，同步重扫 `revision` 递增不重计 |

### 3.2 伴生 `.db` 轮次耗时推算 (`duration.ts`)

- **切分边界**：按 `idx` 升序扫描 `steps`：
  - 每次遇到 `step_type === 14`（`USER_INPUT`）开启一个新轮次（以该 `USER_INPUT` 的 `idx` 为 `startIdx`）。
  - 若会话无 `step_type === 14`（例如子代理独立会话），整个会话作为 1 个轮次（`startIdx = 0` 或首步 `idx`）。
- **每轮耗时计算**：
  - 筛选轮次内是否存在模型调用步（`step_type === 15` 或 `23`，或对应 `idx` 在 `transcript.jsonl` 中产出了用量事件）。仅无模型调用的空轮次忽略。
  - 在该轮全部包含合法时间戳的步骤中取 `minStart = min(t1)` 与 `maxEnd = max(t8 ?? t7 ?? t32)`。
  - 若 `minStart`、`maxEnd` 存在且 `maxEnd >= minStart`：
    - `duration = known(maxEnd - minStart)`
    - `endedAt = new Date(maxEnd).toISOString()`
    - `turnKey = turnKey('antigravity', `${conversationId}\0${startIdx}`)`
    - `model`：收集该轮所有模型调用步的已知 `model` 名，若去重后恰有 1 个值则取该值，否则 `null`。
- **缺失/异常降级**：若文件产出了用量事件（`events.length > 0`）但 `.db` 缺失/损坏或未能计算出任何有效轮次耗时（且至少有一个有效发生时间），参照 `claude/duration.ts:65-76` 输出一条 `unknownMetric` 耗时占位（`turnKey = turnKey('antigravity', `${sessionKey}\0session-missing-duration`)`），绝不写 `0`。

### 3.3 仓库归属与 SCP URL 规范化 (`identity.ts`)

1. `file://` URI 使用 `fileURLToPath` 解码百分号路径并经 `path.win32.normalize` 标准化。
2. `git_origin_url` 兼容：
   - SCP 格式 `git@host:owner/repo.git`（匹配 `^([^@/\s]+)@([^:/\s]+):(.+)$` 且不含 `://`）先转为 `ssh://${user}@${host}/${path}`；
   - 使用 `new URL(...)` 解析 `https:` / `http:` / `ssh:`，剥离 `username`/`password`，移除尾部 `/` 与 `.git`；
   - `canonicalUrl = ${url.protocol}//${url.hostname.toLowerCase()}${pathname}`，`repoId = sha256('repository\0' + canonicalUrl)`（SCP → `ssh://host/owner/repo`，HTTPS 剥离凭据 → `https://host/owner/repo`，与 `codex/identity.ts:96-123` 哈希公式 100% 一致）。
3. 仅路径无远程 URL（或 App/IDE 空工作区）返回 `repoId: null`，进入待归属；已归属记录若设置了工作区排除目录，确保在扫描或报表层级按排除规则正确过滤。

---

## 4. 跨层统计口径说明 (`accountingNote`)

### 4.1 契约与默认值

1. `ToolDescriptor`（`src/main/services/ingestion/types.ts`）新增 `readonly accountingNote?: string`。
2. 4 个内置生产工具的口径文案：
   - `codex`：`Token 取自本地 token_usage_record（忽略累计汇总与镜像行）；耗时取自会话原生完成事件时长。`
   - `claude-code`：`Token 取自本地助手消息 usage（忽略结果汇总行）；耗时取自本地 turn_duration 记录。`
   - `grok`：`Token 与耗时均取自本地 updates.jsonl 的 turn_completed 整轮事件（忽略会话累计快照）。`
   - `antigravity`：`Token 取自本地 transcript.jsonl（含独立 CLI、Orca 托管及桌面端）；缓存写入未记录记为不适用；耗时按会话步级起止时间差推算，可能包含审批等待或中断时间。`

### 4.2 两条展示链路（严格不改 `LedgerTable` 账本表格）

1. **设置弹窗 → 数据来源**：
   - `ToolSourceStatus`（`src/shared/contracts/source-status.ts`）新增可选 `readonly accountingNote?: string`，并在 `isToolSourceStatus` 校验 `record.accountingNote === undefined || typeof record.accountingNote === 'string'`。
   - `readToolSourceStatuses`（`read-source-status.ts`）从 `adapter.descriptor.accountingNote` 透传该字段（省略时保持 `undefined`）。
   - `SettingsDialog.tsx` 的 `SourceRow` 在原有 3 列下方/明细下方渲染一行浅色口径说明（`text-[11px] leading-relaxed text-[var(--meta)]`），让用户在同一来源行核查到统计口径差异；主账本表格 `LedgerTable.tsx` 完全不作改动。
2. **Excel 导出 → 「汇总」工作表**：
   - `ReportToolOption`（`src/shared/contracts/usage-report.ts`）新增可选 `readonly accountingNote?: string`；`report.ts` `toolOptions()` 转发 `tool.accountingNote`。
   - `WorkbookSnapshot['summary']`（`export-snapshot.ts`）新增 `readonly toolNotes: readonly { readonly toolId: string; readonly displayName: string; readonly note: string }[]`：
     - 若 `query.toolId !== null`，仅收录当前所选工具的口径说明；
     - 否则收录 `report.tools` 中所有带有非空 `accountingNote` 的工具；测试夹具未提供时为空数组，保证与原有导出测试完全向后兼容。
   - `write-workbook.ts` 的 `summarySheetData()` 当 `summary.toolNotes.length > 0` 时，在「汇总」工作表末尾追加分组标题行「工具统计口径说明」及每个工具一行（左列工具名、右列口径说明文本，`wrap: true`）。

---

## 5. 兼容性、安全与回退

- **只读隔离**：所有目录、`.jsonl` 与 `.db` 仅只读打开，绝不写回原工具文件；提示正文、思维链、密码与原始 UUID 均不进入 SQLite、诊断日志或 Excel。
- **零数据库迁移**：复用现有 `usage_events`、`event_sessions`、`turn_durations`、`source_files`、`event_workspaces` 与归属表。
- **可逆回退**：如遇紧急问题需下线，仅需移除 `PRODUCTION_TOOL_ALLOWLIST` 与 `production-registry.ts` 中 `antigravity` 两处注册即可退回未准入状态，不影响其它 3 款工具与现有账本。
