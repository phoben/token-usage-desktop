# Antigravity (agy) Adapter 验收报告

- **任务**：`12-09-antigravity-cli-adapter`
- **基线提交**：`5fd34c7a21a17096d1178f87b4cb73ddc8f2d212`
- **计划版本**：`34686747cb5baf006ededb12946e44a520128066c1601e2ebb42624aafda5d93`
- **分支**：`phoben/增加Antigravity的支持`
- **会话 ID**：`71b7afc4-645d-4f90-aa71-fa929456bc48`

## 1. 需求验收矩阵（R1 - R9）

| 需求 | 验证范围 | 结果 | 证据与方法 |
| --- | --- | --- | --- |
| R1：三目录自动发现与环境变量覆盖 | `%USERPROFILE%\.gemini\antigravity-cli`、`%APPDATA%\orca\agy-sessions\<hash>`、`%USERPROFILE%\.gemini\antigravity` 及 `TOKEN_USAGE_ANTIGRAVITY_HOME` | 通过 | `paths.ts` 与 `parse.test.ts`（`antigravity discovers and lists transcripts across direct, container, and env override roots`）验证通过 |
| R2：Usage 采集口径与零敏感入库 | `PLANNER_RESPONSE` / `CHECKPOINT` / `ERROR` usage 映射；`uncachedInput` 不扣减 `cacheRead`；`cacheWrite` 缺失记 `unsupportedMetric`；正文/标题/凭证不入库 | 通过 | `parse.ts`、`parse.test.ts` 与脱敏样本 `tests/fixtures/antigravity/sanitized-transcript.jsonl` 全量通过 |
| R3：项目归属与仓库标识对齐 | companion `.db` `trajectory_metadata_blob` + percent-encoded `file://` URI + SCP/SSH/HTTPS 归一化生成与 Codex 一致的 `repoId` | 通过 | `proto.ts`、`identity.ts`、`meta-db.ts` 与 `identity.test.ts`（3 条单测全部通过） |
| R4：单轮耗时推导与缺失降级（选 B） | companion `.db` `steps` 按 `USER_INPUT (step_type = 14)` 分段计算 `max(t8) - min(t1)`；缺失 `.db` 时输出 `unknownMetric` | 通过 | `duration.ts` 与 `duration.test.ts`（2 条单测全部通过） |
| R5：复扫零重复、截断替换、删除排除与故障隔离 | 复扫增量 0 重复、`steps` 追加触发重算、目录排除同步、`.db` 损坏不阻塞 Codex / Claude Code / Grok Build | 通过 | `reconcile.test.ts`、`fault.test.ts` 与隔离数据库本机只读实测（见第 3 节） |
| R6：跨层 `accountingNote` 契约与设置页来源说明 | `ToolDescriptor` -> `ToolSourceStatus` 契约校验 -> `SettingsDialog.tsx` 展示各工具 `统计口径：...`（主表格不展示提醒） | 通过 | `source-status.test.ts`、`read-source-status.test.ts`、`01-main-ledger-antigravity.png`、`02-settings-sources-notes.png` |
| R7：导出 Excel「汇总」页按工具筛选统计口径说明 | `ReportToolOption.accountingNote` -> `export-snapshot.ts` / `write-workbook.ts`「工具统计口径说明」区块 | 通过 | `export-snapshot.test.ts`（`readXlsxSheets` 回读验证全量与按 `toolId` 过滤场景） |
| R8：生产注册表、Allowlist、图标资源与分享海报 | `production-allowlist.ts`、`production-registry.ts`、`agent-icon-assets.test.ts`、`share-poster-svg.ts` | 通过 | `pnpm test` 全量 236 项通过，设置弹窗与主账本表格图标实测可见 |
| R9：PRD、蓝图与适配器规范同步 | 更新 `docs/PRD.md`、`docs/蓝图.md`（新增 D9 与变更记录）、`.trellis/spec/backend/tool-source-adapter.md`（§2 / §4.1 / §9.1 / §11.6） | 通过 | 文档与代码实现核对一致 |

## 2. 自动化门禁检查

在所有代码与文档改动完成后，于工作区根目录执行以下命令并全部通过：

1. `pnpm typecheck`（`tsc --noEmit`）—— 退出码 `0`
2. `pnpm lint`（`eslint .`）—— 退出码 `0`
3. `pnpm test`（`tsx --test "src/**/*.test.ts"`）—— `tests 236`, `pass 236`, `fail 0`, `skipped 0`
4. `pnpm test:db`（`vite build --config vite.db-check.config.ts && electron out/db-check/index.cjs`）—— 输出 `db check ok`，退出码 `0`
5. `pnpm build`（preload + main + renderer Vite 生产构建）—— 退出码 `0`

## 3. 本机隔离复扫与实际窗口视觉验收

- **本机只读隔离复扫验证**：使用隔离临时 SQLite 库只读扫描本机 Antigravity 目录（两轮全量扫描）：
  - `listedFiles = 32`
  - `eventsPass1 = 1401`、`eventsPass2 = 1401`、`newEventsOnRescan = 0`
  - `durationsPass1 = 53`、`durationsPass2 = 53`
  - `projectsPass1 = 2`、`assignedPass1 = 1315`、`unassignedEventsPass1 = 86`
- **实际运行窗口截图验证**（`pnpm exec electron` 加载隔离测试库实拍，无正文/敏感凭据外泄）：
  - 主账本工作区明细（验证 Antigravity 行与合计、工具图标、且表格内未插入口径提醒）：`evidence/screenshots/01-main-ledger-antigravity.png`
  - 设置 → 数据来源（验证 4 个工具行、状态徽标与各自 `统计口径：` 说明）：`evidence/screenshots/02-settings-sources-notes.png`
