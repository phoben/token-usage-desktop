# 实施顺序

1. `backfill-progress` 契约、`read-backfill-progress` 与计数测试。
2. `emit-budget` 节流；`session-scan` 在写入后回调；运行时组快照并经 worker / IPC / preload 推送。
3. `presentBackfillBanner`、`BackfillBanner`、`useLedgerReport`、`UsageLedgerScreen`。
4. 把新测试加入 `package.json` 的 `test` 脚本。`pnpm typecheck`，并单独跑新增测试。

## 不做

不改报表 SQL，不在进度消息里放路径，不新增数据库迁移。
