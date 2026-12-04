# 贡献说明

感谢参与 **Token Usage Desktop**。本文说明如何在本地开发、提交流程，以及新增工具来源时的入口。产品行为以 [docs/PRD.md](docs/PRD.md) 为准；目录落点以 [docs/project-structure.md](docs/project-structure.md) 为准。

## 开发环境

- Windows 11
- Node.js 22+、pnpm 10+

```powershell
pnpm install
pnpm dev
```

提交前建议运行：

```powershell
pnpm typecheck
pnpm lint
pnpm test
```

SQLite 迁移与入账冒烟使用 `pnpm test:db`（Electron，可能在本机临时目录清理时遇到权限问题，换隔离目录重试）。

安装包构建（不签名）：

```powershell
pnpm pack:win
```

输出在 `release/`。可重现构建应在**干净、已提交**的提交上用隔离工作区打包，见 [.trellis/spec/backend/packaging.md](.trellis/spec/backend/packaging.md)。本地 `pnpm dev` 使用带 `-dev` 后缀的 `userData`，与安装版隔离。

## 协作约定

- TypeScript 严格模式；统计与去重规则集中在主进程业务模块，不在 UI 或 IPC 里重复计算。
- 主进程拥有采集、SQLite、导出与 Windows 生命周期；renderer 只通过 preload 暴露的白名单 API 访问。
- 不得向 renderer 暴露原始 `ipcRenderer`、任意 SQL 或通用文件读写。
- 修改数据库结构时新增单调递增的迁移文件，**不**原地改已发布迁移。
- 会话正文、完整用户提示、凭证不得进入数据库、导出、测试样本或应用日志。可入库的一句会话标题规则见 PRD「本地数据边界」。

AI 协作者请同时阅读仓库根目录 [AGENTS.md](AGENTS.md) 与 `.trellis/spec/` 中对应层的规范。

## 新增工具来源

1. 阅读 [docs/ADAPTER.md](docs/ADAPTER.md)（指向 PRD 交付清单与 [`.trellis/spec/backend/tool-source-adapter.md`](.trellis/spec/backend/tool-source-adapter.md) §2.1 生产准入）。
2. 在 `src/main/services/ingestion/sources/<tool-id>/` 实现适配器；脱敏或合成样本放在 `tests/fixtures/`。
3. **仅当**满足准入条件后，才把 `toolId` 加入 `src/main/services/ingestion/production-allowlist.ts` 并经 `finalizeProductionAdapters` 注册。
4. 交付工具 SVG（见 PRD「工具图标」）及筛选、聚合、Excel 的契约测试。

首版 MVP 范围内已登记的生产工具以 `PRODUCTION_TOOL_ALLOWLIST` 为准；未准入的实现可以留在仓库中，但不得进入正式安装包的采集注册表。

## Issue 与 PR

- Bug：说明 Windows 版本、是否安装版或 `pnpm dev`、复现步骤与期望行为；勿粘贴日志中的会话正文或路径中的敏感信息。
- 功能：说明与 PRD 的对应关系；超出 MVP 或非目标的能力请先讨论。
- PR：保持范围聚焦；统计/采集改动附上相关单测或说明未覆盖的缺口。

## 许可证

贡献即表示你同意在 [MIT](LICENSE) 下授权你的改动。