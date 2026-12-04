# Tray

## 1. Scope / Trigger

Use this when changing the tray icon, its hover text, its click behavior, or its context menu.

## 2. Contracts

`src/main/lifecycle.ts` owns the tray. Closing a window still hides it. `退出` is the only menu action that stops collection and quits.

Left click and double-click both toggle the main window: visible and not minimized hides it; hidden or minimized shows and focuses it. A second click inside 500ms is ignored, so one double-click is one toggle.

The hover text is today's total tokens, then at most five projects with a non-zero known total today, highest first, one project per line. The string stays within 127 characters. Unknown totals stay `—`. Known zero stays `0`. Unsupported duration stays `不适用`.

The context menu is `打开主窗口`, today's token total, today's duration, `数据刷新频率`, and `退出`. The frequency submenu is `实时 · 10 秒`, `标准 · 60 秒`, and `延迟 · 300 秒`. Choosing one writes the same scan-mode file as Settings and calls `host.setIntervalMs`. It does not call `setLoginItemSettings`.

Today's numbers come from `host.summary()` on the ledger worker. The window process must not open another SQLite connection for the tray. Tooltip and menu contain project names and totals only: no paths, session titles, or reply text.

`pnpm test:lifecycle` still checks hide-on-close, open, quit, and continued collection while hidden.
