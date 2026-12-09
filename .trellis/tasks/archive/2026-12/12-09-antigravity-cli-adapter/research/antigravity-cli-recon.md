# Antigravity CLI (`agy`) 本地只读调研报告

调研日期：2026-12-09  
调研范围：Windows 本机 `agy` CLI 实装环境与现有 `token-usage-desktop` 源码（只读核验，未修改产品源码）

---

## 1. 已观测 CLI 版本与本地目录布局

- **可执行程序与版本**：`agy.exe` 位于 `%LOCALAPPDATA%\agy\bin\agy.exe`，`agy --version` 输出 `1.5.27`。
- **本地存储根目录（共享同一套目录与文件结构）**：
  1. **独立 CLI 目录**：`%USERPROFILE%\.gemini\antigravity-cli\`（`trajectory_meta.source = 17`；观测到 4 个会话库，1 条用量事件）
  2. **Orca 托管 `agy` 会话目录**：`%APPDATA%\orca\agy-sessions\<hash>\`（`trajectory_meta.source = 17`；观测到 22 个会话库，1,149 条用量事件）
  3. **Antigravity App / IDE 目录**：`%USERPROFILE%\.gemini\antigravity\`（`trajectory_meta.source = 1`；观测到 5 个会话库，85 条用量事件）
- **跨目录重合度**：在全部 31 个已观测会话中，三个目录的 `conversation_id`（`cascade_id`）及底层响应 ID **重合数为 0**，彼此独立且互不重复。
- **典型目录树**：
  - `<root>/brain/<conversation-uuid>/.system_generated/logs/transcript.jsonl`（与 `transcript_full.jsonl`）
  - `<root>/conversations/<conversation-uuid>.db`（含 SQLite WAL 伴生文件 `*.db-wal` / `*.db-shm`）
  - `<root>/conversation_summaries.db`（摘要索引库，含标题、状态、工作区 URI 等）

---

## 2. 主事件日志（`transcript.jsonl`）与伴生 SQLite（`conversations/<uuid>.db`）对比

- **文件覆盖率**：已观测全部 31 个会话均同时存在 `transcript.jsonl` 与 `<uuid>.db`（0 个仅 DB、0 个仅 transcript）。
- **实时写入与检查点适配**：
  - `conversations/<uuid>.db` 启用了 SQLite `journal_mode = wal`；活动会话写入期间，新数据先落入 `*.db-wal`，主 `.db` 文件自身的 `size` 和 `mtimeMs` 可能滞后。
  - `brain/<uuid>/.system_generated/logs/transcript.jsonl` 为 UTF-8 逐行追加 JSONL，每个步骤写入即更新文件长度与修改时间，天然适配 `session-scan.ts` 基于文件 `size` + `mtimeMs` 的增量检查点机制，不会出现 WAL `mtimeMs` 盲区。
- **`transcript.jsonl` 行结构**：
  - 公共字段：`step_index`（整数；在全部 4,099 行统计中单文件内重复率为 0）、`source`（`USER_EXPLICIT` | `MODEL` | `SYSTEM`）、`type`（`USER_INPUT` | `PLANNER_RESPONSE` | `GENERIC` | `SYSTEM_MESSAGE` | `ERROR_MESSAGE` | `CHECKPOINT`）、`status`（`DONE` | `RUNNING` | `ERROR`）、`created_at`（ISO 8601 UTC 字符串）。
  - 用量字段（在 1,237 行中出现：1,229 条 `PLANNER_RESPONSE/DONE`、6 条 `CHECKPOINT/DONE`、2 条 `PLANNER_RESPONSE/ERROR`）：`input_tokens`、`cache_read_tokens`、`output_tokens`；`model` 字段在 1,231 条 `PLANNER_RESPONSE` 中存在，在 6 条 `CHECKPOINT` 中缺省。
  - 会话首句标题来源：首个 `source === 'USER_EXPLICIT'` 且 `type === 'USER_INPUT'` 的记录 `content`（实测可能带有 `<...>` XML 包装标签，可由 `src/main/services/usage/session-identity.ts` 中既有 `titleFromMessageText` 规则跳过标签并清洗）。

---

## 3. Token 口径交叉验证（1,237 / 1,237 全量一致）

将 `transcript.jsonl` 与伴生 `conversations/<uuid>.db` 的 `steps.metadata`（protobuf field 9）逐条比对：

| 指标 / 字段 | `transcript.jsonl` 字段 | `.db` `steps.metadata` (field 9) | 实测结论与映射口径 |
| --- | --- | --- | --- |
| 模型名 | `model`（如 `gemini-4-neon-high`、`gemini-pro-orchestrator-neon`、`gemini-flash-worker-agy`） | `f9.1` 模型枚举整数（如 `1532`、`1537`、`1669`） | `PLANNER_RESPONSE` 直接取 `model` 字符串；`CHECKPOINT` 无 `model` 时记 `null`（或按需查 `.db` 枚举） |
| 未缓存输入 | `input_tokens` | `f9.2` | **实证为未缓存输入（`uncachedInput`），不含 `cache_read_tokens`**，直接映射 `known(input_tokens)` |
| 缓存读取 | `cache_read_tokens` | `f9.5` | 直接映射 `cacheRead: known(cache_read_tokens)` |
| 缓存写入 | 无该字段 | 无 `f9.4` 记录 | 在已观测 Gemini 记录中均不输出；若可选写入字段存在则记 `known(n)`，否则记 `unsupportedMetric`（绝不伪造为 `0`） |
| 输出 | `output_tokens` | `f9.3` | 映射 `output: known(output_tokens)`；且经 1,236/1,236 条验证 `f9.3 === f9.9(thinking) + f9.10(visible)` |
| 发生时间 | `created_at` | `f1` / `f8`（Unix 秒 + 纳秒） | 映射 `occurredAt` 为 `created_at` 的标准 ISO 8601 时间，严禁使用文件 `mtimeMs` |
| 幂等键 | `conversationId` + `step_index` | `f9.7` 响应 ID | `sha256('antigravity-step\0' + conversationId + '\0' + stepIndex)`；全量 0 重复、无原始 UUID、不依赖 `.db` 是否存在 |

**关键算术证据（证明 `input_tokens` 不含 `cache_read_tokens`）**：
- 连续步缓存递进：step 1 `input_tokens = 15203, cache_read = 0` → step 3 `cache_read = 15204, input_tokens = 7111`；step 11 `input_tokens = 7223, cache_read = 23584`（和为 `30807`）→ step 18 `cache_read = 30808, input_tokens = 12081`。
- `CHECKPOINT` 步骤中 `input_tokens = 4104` 远小于 `cache_read_tokens = 511505`，证明 `input_tokens` 绝非包含缓存的总输入。

---

## 4. 工作区与 Git 仓库归属（伴生 `.db` `trajectory_metadata_blob`）

- **只读与 WAL 实测**：在 Node v24 与当前工程 `better-sqlite3` 环境下，使用 `{ readonly: true, fileMustExist: true }` 打开处于活动 WAL 模式的 `<uuid>.db`（实测 `1587c366...` 活动会话库），可正常只读读取 `trajectory_metadata_blob`。
- **`trajectory_metadata_blob`（`id = 'main'`）Protobuf 线格式结构**：
  - Field `1`（重复 `WorkspaceInfo` 消息）：
    - Subfield `1`：工作区绝对 URI（`file:///...`，中文路径会被百分号编码，需经 `fileURLToPath` 解码为本地路径）
    - Subfield `2`：Git 根绝对 URI（`file:///...`）
    - Subfield `3`（嵌套 `Repository` 消息）：Subfield `1` = `<owner>/<repo>`，Subfield `2` = `git_origin_url`
    - Subfield `4`：当前分支名（`branch`）
  - Field `7`：回退 `cwd` URI（`file:///...`）。
- **URL 格式差异与避坑要点**：
  - 实测 `git_origin_url` 同时出现三种格式：`https://...`、`ssh://git@...`，以及 SCP 简写 **`git@host:owner/repo.git`**。
  - 既有 `src/main/services/ingestion/sources/codex/identity.ts:96-123` 的 `canonicalRepository` 直接调用 `new URL(value)`，会把 SCP 格式 `git@host:owner/repo.git` 判定为非法并返回 `null`。
  - 因此 Antigravity 的身份规范化必须先将 SCP 格式 `git@host:owner/repo.git` 转为 `ssh://git@host/owner/repo.git`，再剥离账号口令与 `.git` 后缀，计算与 `codex/identity.ts` 完全一致的 `sha256('repository\0' + canonicalUrl)`，从而确保同一仓库跨 Codex 与 Antigravity 正确合并为同一个项目。
- **App / IDE 无工作区记录**：独立 App/IDE 目录（`source = 1`）的 `trajectory_metadata_blob` 中 `cwd` 与 `WorkspaceInfo` 为空，按规范保持 `repoId: null`，自然进入「待归属」。

---

## 5. 轮次耗时观察

- `transcript.jsonl` 仅包含单步 `created_at`，不包含结束时间或耗时字段；Antigravity 也不产生专门的 `turn_duration` 汇总事件。
- `.db` `steps.metadata` 含创建/完成时间戳（`f1` 与 `f8`），但无内置显式 `turn_duration` 语义。
- 待与用户确认首期 `durationCapability` 采用 `'unsupported'`（界面与报表展示「不适用」，零臆测）还是从 `.db` `steps.metadata` 推导耗时。

---

## 6. 代码库集成锚点与 §2.1 准入评估

### §2.1 生产准入评估
1. **本地落盘**：满足（本地只读 `transcript.jsonl` + 只读 `.db`，不依赖网络或自建 hook）。
2. **逐事件用量**：满足（1,237/1,237 精确对账，四分量清晰，缺项标 `unsupported`）。
3. **时间与幂等**：满足（每行 `created_at` 与稳定确定性 `eventKey`，复扫 0 增量）。
4. **产品范围**：待用户确认扫描范围与耗时策略后，同步更新 `docs/PRD.md` 与 `docs/蓝图.md`。

### 关键源码锚点
- 准入白名单：`src/main/services/ingestion/production-allowlist.ts:7`（当前为 `['codex', 'claude-code', 'grok']`）
- 生产注册表：`src/main/services/ingestion/production-registry.ts:42-48`
- 解析版本：`src/main/services/ingestion/parser-version.ts:2`（当前 `sessionParserVersion = 3`；新 `toolId` 无历史检查点，无需仅因新增工具而强行改旧检查点，除非公共解析逻辑变化）
- 排除目录判断：`src/main/services/ingestion/session-exclusion.ts:8-21`（**关键注意点**：当前仅调用 Codex `readLeadingEvidence`，尚未识别 Antigravity 工作区路径，需要在设计中决定是否在扫描层补齐排除路径识别）
- 图标资源：`src/renderer/assets/agent-icons/antigravity.png` **已随仓打包**，由 `src/renderer/features/usage-ledger/agent-icon-assets.ts:4-19` 自动索引；需同步更新 `src/renderer/features/usage-ledger/agent-icon-assets.test.ts:12` 断言及 `src/renderer/features/usage-ledger/share-poster-svg.ts:203-214` 矢量兜底分支
- Worker 打包配置：`vite.main.config.ts:5-10`（`better-sqlite3` 已设为 external，可在 `parse-worker` 与 `ledger-worker` 中直接只读打开伴生 `.db`）
