# 实施顺序

1. 迁移 + `group-store.ts` + `ensureProject` 挂钩 + db-check
2. 共享契约 + IPC + `report.ts` / `load-report`
3. `present-report` + `report-header` + `export-snapshot`
4. `preload` + `useLedgerReport` + 设置分组维护
5. 侧栏 DnD（`ProjectSidebar` 重构）
6. 单元测试 + `pnpm typecheck` + `pnpm test`