# 工具适配器接入（维护者）

新增或修改采集来源时，按下列顺序阅读并实现。**仅实现代码不足以进入正式安装包**；须满足生产准入并更新 allowlist。

## 必读文档

| 文档 | 内容 |
| --- | --- |
| [PRD.md — 新增工具的交付清单](PRD.md) | 证明有账可对、实现与注册、样本与预期账本、发布验收 |
| [PRD.md — R11 / US-07](PRD.md) | 扩展机制与虚构第三工具验收方式 |
| [.trellis/spec/backend/tool-source-adapter.md](../.trellis/spec/backend/tool-source-adapter.md) | 可执行契约、隐私字段、架构 |
| 同上 **§2.1 生产准入** | `PRODUCTION_TOOL_ALLOWLIST` 与 `finalizeProductionAdapters` 硬门禁 |
| [.trellis/spec/backend/sqlite-ledger.md](../.trellis/spec/backend/sqlite-ledger.md) | 入账、标题、耗时、迁移 |

## 代码落点

- 适配器：`src/main/services/ingestion/sources/<tool-id>/`
- 生产注册：`src/main/services/ingestion/production-registry.ts`（经 `finalizeProductionAdapters`）
- 准入列表：`src/main/services/ingestion/production-allowlist.ts`
- 图标：`descriptor.iconKey` → `src/renderer/assets/agent-icons/<iconKey>.png`（Orca 套装）或 `agent-icon-assets.ts` 注册的 SVG；见 `.trellis/spec/backend/tool-source-adapter.md` §10
- 样本：`tests/fixtures/`（脱敏或合成，不得含正文）

## 准入检查清单（摘要）

1. **本地只读落盘**：不依赖联网额度 API 或用户自建侧车。
2. **逐事件用量**：可映射 PRD 规定的 Token 分量；缺项标 unknown/unsupported。
3. **时间与幂等**：稳定 `occurredAt` 与 `eventKey`；复扫不重计。
4. **产品范围**：PRD / 蓝图已纳入；从未准入列表（如 Cursor）移出前须经对账与确认。

未满足时可将实现留在 `sources/<tool-id>/` 并编写单测，但**不要**加入 `PRODUCTION_TOOL_ALLOWLIST`。

## 验证

- 契约与回归：`pnpm test`（含该来源目录下的 `*.test.ts`）
- 端到端入账与迁移：`pnpm test:db`
- 与既有 Codex / Claude Code 工具链路的故障隔离测试保持通过

发布前须在真实装机样本上完成对账；细节见 PRD 交付清单第 4 步与蓝图 C1。