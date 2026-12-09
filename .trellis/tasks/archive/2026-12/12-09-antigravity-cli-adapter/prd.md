蓝图: 待获批实施时登记至 docs/蓝图.md（增量 D 段）

# 增加对 Antigravity CLI (agy) 的支持

> 复杂度判定：**复杂任务**。依据：需按 `.trellis/spec/backend/tool-source-adapter.md` 新增生产工具适配器、解析 `transcript.jsonl` 并只读读取伴生 SQLite（`conversations/<uuid>.db`）中的 protobuf 元数据与步级时间戳推算轮次耗时、兼容 SCP Git 远程 URL 以跨工具合并项目归属、扩展跨层契约 `accountingNote` 在设置页与导出 Excel「汇总」页展示所有工具的统计口径说明、更新图标测试与分享海报矢量兜底、同步 `docs/PRD.md` / `docs/蓝图.md` / `tool-source-adapter.md`，并以脱敏真样本对账和 Electron 实窗双截图完成验收。

---

## 1. 目标与用户价值

在 Windows 离线用量账本中完整接入 Antigravity（覆盖独立 `agy` CLI、Orca 托管 `agy` CLI 与桌面端 App/IDE 三处本地只读记录）的 Token 消耗与推算轮次耗时统计，并让各工具的统计口径透明可核查：

- 开发者无需自建 hook 侧车或调用联网额度接口，即可在今日视图与历史视图中按项目、工作区、工具、会话和模型追溯 Antigravity 用量。
- 拥有同仓库 Git 远程证据的 Antigravity 会话自动与 Codex / Claude Code / Grok Build 合并到同一项目；无仓库证据的记录保留在「待归属」，支持手动分配与记住映射。
- 在**设置 → 数据来源**列表与导出 **Excel「汇总」表**中展示每款工具的统计口径说明（不在账本表格内插入额外提醒），明确提示 Antigravity 耗时基于步级时间戳推算且可能包含审批等待或中断时间。

---

## 2. 已确认事实与源码锚点

经只读调研（详见 [antigravity-cli-recon.md](research/antigravity-cli-recon.md)）与代码核查确认：

1. **三处同构本地目录（零重叠）**：本机实装 `agy.exe 1.5.27`，独立 CLI（`%USERPROFILE%\.gemini\antigravity-cli`）、Orca 托管 CLI（`%APPDATA%\orca\agy-sessions\<hash>`）与 Antigravity App/IDE（`%USERPROFILE%\.gemini\antigravity`）共享 `brain/<uuid>/.system_generated/logs/transcript.jsonl` + 伴生 `conversations/<uuid>.db` 布局；全量 31 个会话间 `conversation_id` 与响应 ID 重合率为 `0`。
2. **主日志与 SQLite 账目一致**：`transcript.jsonl` 逐行追加且无 WAL 延迟盲区，与伴生 `.db` `steps.metadata`（protobuf field 9）的 1,237 条用量记录 **100% 数值一致**。算术验证 `input_tokens` 为未缓存输入（`uncachedInput`），`cache_read_tokens` 为缓存读，`output_tokens` 为输出（含思考），未出现 `cache_write` 字段。
3. **伴生 `.db` 可在 WAL 模式下只读访问**：`trajectory_metadata_blob`（`id = 'main'`）包含百分号编码的 `file://` 工作区路径、`git_origin_url`（含 `https://`、`ssh://` 与 SCP `git@host:owner/repo.git`）与分支；`steps` 表包含 `idx`、`step_type`（`14=USER_INPUT`、`15=PLANNER_RESPONSE`、`23=CHECKPOINT`）与 `metadata` 步级时间戳（`f1` 创建 / `f8` 完成，缺 `f8` 可回退 `f7`/`f32`）。
4. **关键源码锚点**：
   - 适配器契约与注册：`src/main/services/ingestion/types.ts:15-21`、`production-allowlist.ts:7`、`production-registry.ts:42-48`、`session-exclusion.ts:8-21`、`vite.main.config.ts:5-10`
   - 仓库哈希公式：`src/main/services/ingestion/sources/codex/identity.ts:96-123`（基于 `new URL()`，尚不支持 SCP 格式 `git@host:owner/repo.git`）
   - 来源状态与设置 UI：`src/shared/contracts/source-status.ts:3-29`、`src/main/services/ingestion/read-source-status.ts:8-61`、`src/renderer/features/usage-ledger/SettingsDialog.tsx:68-78,298-321`
   - 报表与 Excel 导出：`src/shared/contracts/usage-report.ts:97-101`、`src/main/services/usage/report.ts:774-790`、`src/main/services/usage/export-snapshot.ts:34-83`、`src/main/services/usage/write-workbook.ts:73-114`
   - 图标资产：`src/renderer/assets/agent-icons/antigravity.png`（已随仓）、`src/renderer/features/usage-ledger/agent-icon-assets.ts:4-19`、`agent-icon-assets.test.ts:12`、`share-poster-svg.ts:203-214`

---

## 3. 需求清单

- **R1 多目录只读发现与扫描**：实现 `toolId = 'antigravity'`、`displayName = 'Antigravity'`、`iconKey = 'antigravity'`、`platforms = ['win32']`、`durationCapability = 'recorded-turn'`。默认扫描三处目录：`%USERPROFILE%\.gemini\antigravity-cli`、`%APPDATA%\orca\agy-sessions\<hash>`、`%USERPROFILE%\.gemini\antigravity`；当环境变量 `TOKEN_USAGE_ANTIGRAVITY_HOME` 非空时（支持单目录或 `path.delimiter` 分隔多目录），仅扫描覆盖目录。多目录探测：任一目录可读即报 `readable`，全部缺失报 `not-found`，存在目录但全部无权限报 `denied`。枚举非空 `brain/<uuid>/.system_generated/logs/transcript.jsonl`。
- **R2 `transcript.jsonl` 逐行解析与四分量口径**：流式逐行解析，入账所有含有效非负整数用量且带合法 `created_at` 的模型调用行（含 `PLANNER_RESPONSE` 与 `CHECKPOINT`），忽略无用量行（如 `USER_INPUT`、`GENERIC`、`SYSTEM_MESSAGE`）。映射 `uncachedInput = known(input_tokens)`、`cacheRead = known(cache_read_tokens)`、`cacheWrite = unsupportedMetric`（若出现可选写入字段则 `known`，禁止伪装 `0`）、`output = known(output_tokens)`；`occurredAt` 严格取行内 `created_at` ISO 8601 UTC 字符串。
- **R3 稳定幂等键与复扫零增量**：以 `sha256('antigravity-step\0' + conversationId + '\0' + stepIndex)` 作为工具内 `eventKey`；同文件重复扫描及末尾追加新步后的增量扫描，已入账事件重复新增条数为 `0`。
- **R4 伴生 `.db` 仓库归属与 SCP 兼容**：只读查询同会话 `conversations/<uuid>.db` 的 `trajectory_metadata_blob`（`id = 'main'`）；解码百分号编码的 `file://` URI 为本地目录；将 SCP `git@host:owner/repo.git` 转为 `ssh://git@host/owner/repo.git` 后规范化为 `ssh://host/owner/repo`（与 `ssh://` 同哈希），`https://user:pass@host/owner/repo.git` 剥离凭据并规范化为 `https://host/owner/repo`（与 `codex/identity.ts` 哈希完全一致）；无仓库 URL（含 App/IDE 空工作区）保持 `repoId: null` 留在待归属；`.db` 缺失、损坏或加锁时降级为空归属证据而不阻断 Token 入账。
- **R5 伴生 `.db` 轮次耗时推算**：只读查询伴生 `.db` `steps` 表的 `idx`、`step_type`、`metadata`（仅解码时间戳 `f1` 创建与 `f8` 完成，缺 `f8` 时回退 `f7`/`f32`，不读取负载正文）。以 `step_type = 14`（`USER_INPUT`）切分轮次（无 `USER_INPUT` 的子代理会话整段视为 1 轮）；对含模型调用（`step_type = 15` 或 `23`）的轮次计算 `durationMs = max(t8) - min(t1)`（非负整数）、`endedAt = ISO(max(t8))`、`turnKey = turnKey('antigravity', conversationId + '\0' + startIdx)`；轮次内模型全相同写该模型名，混合或未知写 `null`。当 `.db` 缺失/损坏/无有效时间戳但该文件已产出用量事件时，输出一条 `unknownMetric` 耗时记录（不写 `0`）。
- **R6 会话标题与隐私边界**：基于 `sessionKey('antigravity', conversationId)` 生成会话标识；从首条 `USER_EXPLICIT`/`USER_INPUT` 文本跳过 `<environment_context>` 及 `<...>` 开头的系统标签行并截断至 80 个代码点加 `…`。完整用户提示、助手回复、思维链、认证凭据与原始 UUID 不得入库、写入应用日志或导出到 Excel。
- **R7 工具统计口径说明（设置页 + Excel 汇总页）**：
  - 在 `ToolDescriptor` 与跨层契约 `ToolSourceStatus`、`ReportToolOption` 新增可选字段 `accountingNote?: string`（附完整 IPC 运行时校验）。
  - 为全部 4 款生产工具（Codex、Claude Code、Grok Build、Antigravity）补充各自准确的统计口径说明；其中 Antigravity 明确告知「Token 取自本地 transcript.jsonl（含独立 CLI、Orca 托管及桌面端）；缓存写入未记录记为不适用；耗时按会话步级起止时间差推算，可能包含审批等待或中断时间」。
  - **设置弹窗 → 数据来源**：在每个工具来源行内展示其 `accountingNote`（保持 `LedgerTable` 账本表格零提醒、不改动表格列与提醒布局）。
  - **Excel 导出 → 「汇总」工作表**：在汇总表底部增加「工具统计口径说明」区块，按当前筛选范围列出各工具（单工具筛选仅列当前工具，未指定工具则列全部带口径说明的工具）的名称与说明文本。
- **R8 生产准入、图标与故障隔离**：通过 `tool-source-adapter.md` §2.1 准入检查后，将 `'antigravity'` 加入 `PRODUCTION_TOOL_ALLOWLIST` 与 `production-registry.ts`；补充 `agent-icon-assets.test.ts` 断言与 `share-poster-svg.ts` 矢量回退；坏行、缺失 `.db`、不可读目录均与 Codex / Claude Code / Grok Build 完全隔离，不阻断既有工具采集与导出；支持设置中「排除工作区」的过滤行为。
- **R9 文档与规范同步**：按 `tool-source-adapter.md` §13 清单更新 `docs/PRD.md`、`docs/蓝图.md`、`.trellis/spec/backend/tool-source-adapter.md`（§9.1、§11 与 `accountingNote` 契约说明）。

---

## 4. 可观察验收标准（逐条映射需求）

- **AC1（映射 R1）**：三处默认目录全缺失返回 `not-found`，全不可读返回 `denied`，任一可读返回 `readable` 并列出全部非空 `transcript.jsonl`；设置 `TOKEN_USAGE_ANTIGRAVITY_HOME` 时严格仅扫描覆盖路径。
- **AC2（映射 R2）**：合成与脱敏 `transcript.jsonl` 验证 `PLANNER_RESPONSE` 与带用量 `CHECKPOINT` 按 `uncachedInput = input_tokens`、`cacheRead = cache_read_tokens`、`cacheWrite = unsupported`、`output = output_tokens` 入账，不将缺失写入缓存写成 `0`，且按 `created_at` 与 Windows 时区跨午夜正确归日。
- **AC3（映射 R3）**：固定样本连续两次扫描及一次文件末尾追加步后的第三次扫描，已入账事件重复新增条数为 `0`，总计与人工核算 100% 一致。
- **AC4（映射 R4）**：伴生 `.db` 解析验证 SCP `git@host:owner/repo.git` 与 `ssh://git@host/owner/repo.git` 生成相同 `repoId`，`https://user:pass@host/owner/repo.git` 剥离凭据后与 `https://host/owner/repo` 生成相同 `repoId` 且与 `codex/identity.ts` 哈希完全一致；中文百分号 URI 正确解码；仅路径无远程 URL 及 App/IDE 无工作区记录留入「待归属」；`.db` 缺失或损坏时仍完成 Token 入账。
- **AC5（映射 R5）**：伴生 `.db` 多轮会话与无 `USER_INPUT` 子代理会话推算耗时精确等于 `max(t8) - min(t1)`（单模型写模型名、多模型写 `null`）；`.db` 缺失/无时间戳但存在用量事件时生成 `unknownMetric` 耗时记录（不写 `0`）；复扫耗时表无重复累加。
- **AC6（映射 R6）**：`<...>` 包装首句被清洗跳过或截取为 `<= 80` 代码点加 `…`；验证数据库、应用诊断文案与导出工作簿中均不含完整提示正文、思维链、远程凭据与原始 UUID。
- **AC7（映射 R7）**：`isToolSourceStatus` 接受合法 `accountingNote` 并拒绝非字符串；设置弹窗「数据来源」展示全部 4 款工具的 `accountingNote` 且 `LedgerTable` 无额外提醒；Excel 导出「汇总」表独立读回包含「工具统计口径说明」区块，且单工具筛选与全部筛选的说明条目与范围一致。
- **AC8（映射 R8）**：坏行或故障来源隔离单测通过，Codex / Claude Code / Grok Build 刷新、查询与 Excel 导出正常；Antigravity 工作区被加入排除目录后报表过滤一致；`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm test:db`、`pnpm build` 全部通过。
- **AC9（映射 R2/R3/R8/R9）**：向 `tests/fixtures/antigravity/` 提交不含正文/个人路径/私有仓名的脱敏样本并附人工对账合计；在本机真实三处目录对隔离临时库执行两次扫描验证复扫新增 `0`；`docs/PRD.md`、`docs/蓝图.md`、`tool-source-adapter.md` 已同步更新。
- **AC10（交付截图证据）**：启动 Electron 实际运行窗口（连接隔离测试/脱敏库）并保存清晰截图至 `.trellis/tasks/12-09-antigravity-cli-adapter/evidence/screenshots/`：(1) 主账本页面（含 Antigravity 工具行、图标、耗时列数值，表格无多余提醒）；(2) 设置弹窗「数据来源」区域（清晰展示全部工具含 Antigravity 的状态与统计口径说明）。

---

## 5. 不包含范围（Out of Scope）

- 不执行 `agy usage` 或任何联网命令/账号额度 API 查询（坚守离线、只读本地记录边界）。
- 不修改、重命名或写入用户目录下的任何 `transcript.jsonl`、`conversations/*.db` 或 `conversation_summaries.db`。
- 不新增或修改 SQLite 数据库迁移脚本（复用现有 `usage_events`、`event_sessions`、`turn_durations`、`source_files` 与归属表）。
- 不新增独立页面，不在 `LedgerTable` 账本表格内增加额外提醒列或提醒行。
- 不改动 Cursor 的暂缓准入状态。

---

## 6. UI 原型

**不适用**。理由：不新增独立页面，不调整账本表格布局与交互结构；Antigravity 沿用已打包的 `src/renderer/assets/agent-icons/antigravity.png` 与现有动态工具渲染路径；设置弹窗仅在既有 `SourceRow` 内增加辅助文字 `accountingNote`（复用 `text-[11px] leading-relaxed text-[var(--meta)]` 主题变量）。实施完成后仍须提交实际运行 Electron 窗口双截图（AC10）作为交付证据。
