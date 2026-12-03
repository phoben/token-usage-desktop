# B1 设计

状态：2026-12-03 已按 `prd.md` 的两项决定批准。

## 边界

| 模块 | 职责 |
| --- | --- |
| `src/main/db/database-path.ts` | 纯函数。根据 `userData` 和可选的显式路径决定文件位置。不导入 Electron。 |
| `src/main/db/migrate.ts` | 对一个已打开的 `better-sqlite3` 连接按顺序应用 `{ version, sql }[]`。不读盘，不导入 Electron。 |
| `src/main/db/migrations/*.sql` | 已发布的 SQL 正文。文件名决定版本顺序。 |
| `src/main/db/open-database.ts` | 仅主进程调用。解析路径、打开连接、把打包进主进程的 SQL 交给 `migrate`。 |
| `src/main/index.ts` | `app.whenReady()` 里先打开并迁移数据库，成功后再注册窗口并开窗。 |

渲染进程、preload 和 `src/shared` 不新增数据库类型或路径。

## 路径

`resolveDatabasePath({ userData, explicitPath })`：

- `explicitPath` 有值时用它。测试只通过这个参数传入临时文件。
- 否则使用 `path.join(userData, "ledger.sqlite")`。
- 未打包时，现有 `env-setup.ts` 已经把 `userData` 指到带 `-dev` 的目录，因此开发文件和正式文件分开。
- 正式包不改 `userData`，文件在 Electron 用户数据目录里。
- 不把库放到仓库、安装目录或源码树。

## 迁移

连接打开后设置 `foreign_keys = ON`、`journal_mode = WAL`。

执行器先保证存在：

```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY NOT NULL,
  applied_at TEXT NOT NULL
);
```

然后按版本字符串升序应用调用方传入的迁移。版本已存在则跳过整段 SQL。每一段成功的迁移和它的版本行在同一个事务里提交。失败则回滚这一段，已完成的更早版本保留，错误向上抛出。

版本号取 SQL 文件名去掉扩展名，例如 `0001_baseline`。列表必须严格递增且不能重复，否则打开数据库失败。

`0001_baseline.sql` 只重复上面这条建表语句，用来证明有一个可追踪的已发布版本。用量、归属、日结等表不在本条迁移里。

主进程通过构建期把 SQL 正文打进主进程包，避免运行时再去源码目录找文件。`migrate.ts` 只接收字符串，测试不依赖 Vite 的资源导入。

## 启动

迁移抛错时不创建窗口，并让本次启动失败退出。窗口全关仍按现有代码退出进程。本任务不改托盘行为。

## 测试

路径函数没有原生模块，可以用 Node 直接测。

迁移测试必须加载本仓库的 `better-sqlite3`。该模块目前只按 Electron ABI 构建，所以迁移测试用 Electron 跑，对着临时文件打开两次。不使用开发目录里的 `ledger.sqlite`。

具体命令在实施第一条能跑通的测试时写入 `implement.md`。在此之前不假定普通 `node` 能打开这个原生模块。

## 回退

尚未发布迁移。若实现不符合验收，删除本任务新增的 `src/main/db/`、启动接线和新脚本即可，没有需要保留的库文件格式。
