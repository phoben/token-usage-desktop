# B1 实施计划

状态：2026-12-03 已批准，开始实施。

## 切片

1. 路径函数和它的失败用例：显式路径优先；缺省时落在传入的 `userData` 下；两条规则互不覆盖。
2. 迁移函数和它的失败用例：空库记入 `0001_baseline`；第二次打开同一文件时版本仍是一条，建表副作用不重复；版本乱序或重复时拒绝执行。测试文件放在临时目录。
3. 主进程在开窗前调用打开函数。迁移失败时不开窗并退出。渲染进程不出现数据库依赖。
4. 跑通的测试命令写回本文件，并加到 `package.json`。同时跑 `typecheck` 和 `lint`。

## 验证

- 路径判断在 `src/main/db/database-path.ts`，不导入 Electron，也不打开 SQLite。
- 迁移、重复打开和连接参数由 Electron 执行临时文件检查。命令：`pnpm test:db`（先构建 `out/db-check/index.cjs`，再执行）。2026-12-03 输出 `db check ok`。
- `pnpm typecheck` 已通过。
- `pnpm exec eslint src vite.db-check.config.ts` 已通过。完整 `pnpm lint` 仍报 `.codex/hooks/lib/skill-catalog-core.cjs` 的既有 `require()` 错误，这次没有改那个文件。
- `pnpm smoke:native` 已通过，输出 `better-sqlite3 ok`。
- `pnpm build` 已通过，主进程包内含 `schema_migrations`。

## 证据

每个切片留下命令和通过结果。迁移测试要能看出第二次打开没有新增版本行。

## 交付边界

本任务可以提交的范围：`src/main/db/`、`src/main/index.ts` 的启动接线、`package.json` 的测试脚本，以及为把 SQL 打进主进程所必需的构建配置。不提交数据库文件，不改渲染进程功能，不提前建立业务表。

提交、归档和 PR 仍按工作流单独批准。当前规划不包含这些动作。
