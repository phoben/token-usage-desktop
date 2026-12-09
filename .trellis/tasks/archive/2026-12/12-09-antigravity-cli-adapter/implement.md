# Antigravity CLI (`agy`) 实施计划

状态：**已定稿（待用户对最终规划评审摘要明确批准后执行 `task.py start`）**  
目标仓库：`E:\Develop\orca\workspaces\token-usage-desktop\增加Antigravity的支持`  
基线分支：`main`（当前基准提交 `5fd34c7`）  
工作分支：`phoben/增加Antigravity的支持`  
执行模式：Antigravity inline 模式（由主会话按 `trellis-before-dev` 逐切片 TDD 实施，按 `trellis-check` 独立核验）

---

## 1. 按业务行为划分的有序 TDD 切片

> 每项均严格遵循 **Red（先写失败测试）→ Green（最小实现）→ Refactor**，完成后运行对应单测再进入下一片。

### Slice 1：三目录发现与环境覆盖（`paths.ts`）
- **被测公开边界**：默认三目录枚举、多根 `discover()` 状态聚合、`listSessionFiles()`、`TOKEN_USAGE_ANTIGRAVITY_HOME` 解析。
- **行为与测试**：
  - 独立 CLI（`~/.gemini/antigravity-cli`）、Orca 托管（`%APPDATA%\orca\agy-sessions\*`）与桌面端（`~/.gemini/antigravity`）均不存在 → `not-found`；全存在但无权限 → `denied`；任一可读 → `readable` 且只列出可读目录下非空 `brain/<uuid>/.system_generated/logs/transcript.jsonl`。
  - 设置 `TOKEN_USAGE_ANTIGRAVITY_HOME`（单目录或 `path.delimiter` 分隔多目录）时严格仅扫描覆盖目录。
- **Mock 边界**：使用 `mkdtempSync` 临时目录树。

### Slice 2：`transcript.jsonl` 流式解析、四分量口径与坏行容错（`parse.ts` + `parse.test.ts`）
- **被测公开边界**：`createAntigravityLineParser`、`parseAntigravityTranscript`。
- **行为与测试**：
  - 覆盖 `PLANNER_RESPONSE/DONE`、`CHECKPOINT/DONE`、`PLANNER_RESPONSE/ERROR`、`USER_INPUT`、`GENERIC`、`SYSTEM_MESSAGE`：
    - `uncachedInput === known(input_tokens)`（验证不减除 `cache_read_tokens`）；
    - `cacheRead === known(cache_read_tokens)`；
    - `cacheWrite === unsupportedMetric`（未提供写入字段时不写 `0`，若显式提供则 `known`）；
    - `output === known(output_tokens)`；
    - `occurredAt` 取行内 `created_at`（按 Windows 时区跨午夜拆日）；
    - `eventKey` 确定性生成、损坏行/缺时间/负数值计入 `gaps` 且不阻断其余事件。

### Slice 3：伴生 `.db` Protobuf 解码与跨工具仓库归属（`proto.ts` + `meta-db.ts` + `identity.ts` + `identity.test.ts`）
- **被测公开边界**：`decodeProtoFields`、`readAntigravityDbMeta`、`antigravityWorkspaceEvidence`。
- **行为与测试**：
  - 使用 `better-sqlite3` 在临时目录生成含 `trajectory_metadata_blob`（`id='main'`）的测试 `.db`（含 WAL 模式）。
  - 验证中文百分号编码 `file://` URI 解码为规范 Windows 路径；
  - 验证 SCP `git@host:owner/repo.git` 与 `ssh://git@host/owner/repo.git` 生成相同 `repoId`，`https://user:pass@host/owner/repo.git` 剥离凭据后与 `https://host/owner/repo` 生成相同 `repoId`，并与 `codex/identity.ts` 哈希完全一致；
  - 验证无远程 URL（含 App/IDE 空工作区）保持 `repoId: null`；`.db` 缺失或损坏时优雅降级返回 `null`。

### Slice 4：伴生 `.db` 轮次耗时推算与缺口降级（`duration.ts` + `duration.test.ts`）
- **被测公开边界**：`extractAntigravityTurnDurations`。
- **行为与测试**：
  - 按 `step_type === 14`（`USER_INPUT`）切分多轮会话，验证每轮 `durationMs === max(t8) - min(t1)`、`endedAt === ISO(max(t8))`、单模型写模型名、混合模型写 `null`。
  - 验证无 `USER_INPUT` 的子代理会话整段合并为 1 轮。
  - 验证 `.db` 缺失/损坏/无时间戳但存在用量事件时，输出 1 条 `unknownMetric` 耗时记录（不写 `0`）；重复扫描不重计耗时。

### Slice 5：适配器装配、会话标题、排除目录与复扫隔离（`adapter.ts` + `session-exclusion.ts` + `reconcile.test.ts` + `fault.test.ts`）
- **被测公开边界**：`createAntigravityAdapter(...).parseSessionFile`、`scanSessionFiles`、`applyEvents`、`applyTurnDurations`、`buildUsageReport`。
- **行为与测试**：
  - 从首条 `USER_EXPLICIT`/`USER_INPUT` 提取标题，跳过 `<...>` 包装行，超 80 代码点截断加 `…`；正文、思维链、凭据与原始 UUID 不出现在数据库、诊断或快照中。
  - 连续两次全量扫描（断言新增 `0`）+ 文件末尾追加新步后第三次扫描（仅增量写入新步）。
  - 故障隔离：Antigravity 损坏或不可读时，Codex / Claude Code / Grok Build 刷新、查询与 Excel 导出正常。
  - 排除目录：验证 Antigravity 所属工作区目录加入排除列表后，扫描/报表按规则隐藏并统计 `omittedWorkspaces`。

### Slice 6：统计口径说明（设置页 + Excel 汇总页）、生产准入与图标适配
- **范围与变更文件**：
  - 契约与校验：`src/main/services/ingestion/types.ts`、`src/shared/contracts/source-status.ts`（含 `isToolSourceStatus` 校验测试）、`src/shared/contracts/usage-report.ts`。
  - 四工具适配器补充 `accountingNote`：`sources/codex/adapter.ts`、`sources/claude/adapter.ts`、`sources/grok/adapter.ts`、`sources/antigravity/adapter.ts`；`read-source-status.ts` 与 `report.ts` 转发。
  - 设置页：`src/renderer/features/usage-ledger/SettingsDialog.tsx` 在 `SourceRow` 展示 `accountingNote`（不改 `LedgerTable.tsx`）。
  - Excel 导出：`src/main/services/usage/export-snapshot.ts` 与 `write-workbook.ts` 在「汇总」工作表底部输出「工具统计口径说明」（按筛选范围过滤，测试通过 `readXlsxSheets` 独立读回验证）。
  - 准入与图标：`production-allowlist.ts`、`production-registry.ts`、`agent-icon-assets.test.ts`（断言 `'antigravity'`）、`share-poster-svg.ts`（`toolIcon()` 增加 `'antigravity'`）；确认 `ingest.test.ts` 与 `production-allowlist.test.ts` 通过。

### Slice 7：文档同步、脱敏真样本对账与 Electron 实窗双截图验收
- **更新文档**：
  - `docs/PRD.md`：更新内置生产工具清单（加入 Antigravity）与范围口径。
  - `docs/蓝图.md`：在增量 D 段新增 Antigravity 条目、记录变更记录，并回写本任务 `prd.md` 首行蓝图编号。
  - `.trellis/spec/backend/tool-source-adapter.md`：在 §9.1 增加 `TOKEN_USAGE_ANTIGRAVITY_HOME`，在 §11 新增 Antigravity 参考实现小节，补充 `accountingNote` 契约说明。
- **脱敏真样本对账与实机复扫**：
  - 从本机真实会话抽取完全脱敏的样本（不含提示正文、用户名、私有仓名、真实 UUID）存入 `tests/fixtures/antigravity/`，附人工核算四项数字与耗时并加自动化对账测试。
  - 在隔离临时 `userData` 库上运行本机真实三目录只读扫描两次，核对第一次入账结果与第二次复扫新增 `0` 条（仅核查计数与脱敏日志，不保留真实内容）。
- **Electron 实窗截图交付证据**：
  - 使用隔离 `TOKEN_USAGE_USER_DATA` 启动 Electron 实际窗口（载入脱敏样本与多工具数据），保存两张清晰截图至 `.trellis/tasks/12-09-antigravity-cli-adapter/evidence/screenshots/`：
    1. 主账本视图（展示 Antigravity 工具行、图标、耗时列与报表汇总，且表格内无多余提醒）；
    2. 设置弹窗展开「数据来源」（展示 4 款工具状态与各自的 `accountingNote` 口径说明）。
  - 导出一次当前范围 `.xlsx` 并独立读回验证「汇总」表口径说明与「明细」表数值一致。

---

## 2. 自动化与验收校验命令（来自 `package.json`）

| 检查项 | 命令 | 覆盖目标 |
| --- | --- | --- |
| 类型检查 | `pnpm typecheck` | TS 严格模式、`verbatimModuleSyntax`、`noUncheckedIndexedAccess` |
| 代码规范 | `pnpm lint` | ESLint 规则（零 error） |
| 单元测试 | `pnpm test` | 含 `sources/antigravity/*.test.ts`、`read-source-status.test.ts`、`export-snapshot.test.ts`、`ingest.test.ts`、`production-allowlist.test.ts`、`agent-icon-assets.test.ts` 等 |
| 数据库与迁移 | `pnpm test:db` | `schema_migrations`、事件/会话/耗时/检查点持久化 |
| 构建打包检查 | `pnpm build` | 主进程（含 `parse-worker`、`ledger-worker`）、preload 与渲染进程构建 |
| 实窗与导出验收 | Electron 隔离窗口截图 + xlsx 读回 | 主账本 + 设置页截图、Excel 汇总表「工具统计口径说明」读回 |

---

## 3. 风险点与回退策略

- **风险 1（活动 WAL 并发读锁）**：`meta-db.ts` 采用 `{ readonly: true, fileMustExist: true, timeout: 1000 }` 单次只读并包裹异常降级；即使 `.db` 短暂锁冲突，Token 事件仍完整入账、耗时降级 `unknownMetric` 而不丢单。
- **风险 2（`write-excel-file` 单元格换行与读回）**：`readXlsxSheets` 仅校验字符串/数值单元格；需在 `export-snapshot.test.ts` 中实测写入并读回「汇总」工作表底部新加的「工具统计口径说明」行，同时确保既有测试用例（未设置 `accountingNote` 的夹具工具）行为完全兼容。
- **风险 3（隐私泄露）**：所有测试夹具与截图必须使用完全脱敏样本（隔离 `userData`），绝不截取或提交本机真实聊天正文、用户名或私有仓库名称。
- **回退点**：若需要临时下线，仅需从 `production-allowlist.ts` 与 `production-registry.ts` 移除 `'antigravity'`，即可安全保留 `sources/antigravity/` 实现与单测而不影响任何现有工具。

---

## 4. 规划批准与授权边界

- **状态约束**：本计划处于 `planning` 阶段，仅存在 `.trellis/tasks/12-09-antigravity-cli-adapter/` 规划文件；在用户在最终规划评审摘要之后**明确批准**前，不修改 `src/`、`tests/`、`docs/`，不执行 `.trellis/scripts/project/task-delivery-gate.mjs --stage start` 与 `task.py start`。
- **获批后动作边界**：
  - 获批「实施」即授权：会话规划反馈 → 执行启动门禁与 `task.py start` → 按 Slice 1–7 实施与全部验证（含脱敏样本对账与 Electron 实窗双截图） → 更新 `docs/PRD.md`、`docs/蓝图.md`、`.trellis/spec/backend/tool-source-adapter.md` → 输出实施结果总结。
  - 本地 `git commit`、Trellis 任务归档（`task.py archive` + `add_session`）、`git push` 及创建 PR 需在用户明确授权范围后执行；默认不自动 `merge`、不打 tag 发版。
