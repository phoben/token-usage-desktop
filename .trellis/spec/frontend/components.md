# Components

Patterns in the frozen ledger screen.

## Missing amounts

`TokenAmount` renders `—` when `value` is `null` or not finite. `MetricStrip` passes `null` when `LedgerView.totals` is `null`. The table summary uses `ledger.totals?.input ?? null`, so a missing total stays an em dash.

Do not render `0` for a range with no sample, a sidebar week, or a sidebar lifetime total. Those sidebar cells pass `null` on purpose. `formatToken` is only for a real number, and it switches to an `M` suffix above 1,000,000. The copy button still copies the full integer.

## Ledger table

`LedgerTable` uses Ant Design `Table` with `pagination={false}`, `showExpandColumn: false`, and `expandedRowKeys` controlled by `useLedgerPrototype`. Expansion is a button in the name cell:

- `data-expand-key` is the row key
- `aria-expanded` follows the key list
- a row without `children` is not a button
- a `note` row spans all five columns and has no amounts

Empty copy comes from `LedgerView.reportMessage` (`role="status"`) and `locale.emptyText`. Both are produced by `build-ledger.ts`. A date outside the sample and a filter with no match use different sentences. Neither path invents zeroes.

The prototype summary label is `当前范围总计（含待归属）`, `当前范围总计`, or `当前项目总计`, chosen in `build-ledger.ts`. The live screen uses `presentReport`. When the report omitted excluded workspaces, those labels gain `不含已排除工作区`, and a known duration of `0` stays `0 毫秒`. See [ledger-presentation.md](./ledger-presentation.md).

## Dialogs

`AssignmentDialog` and `SettingsDialog` are Ant Design `Modal`s with `footer={null}`, `destroyOnHidden`, and a mask color of `rgba(0, 0, 0, 0.58)`.

Assignment confirmation is a second `modal.confirm` from `App.useApp()`, not `window.confirm`. Export is `modal.info` and does not create a file. The startup switch calls `message.info` and stores the boolean in prototype state only.

The assignment dialog lists one row per workspace directory from `aggregateAssignmentRecords`. The session column shows the earliest session title in that workspace. Selecting a row and confirming assigns every event in that workspace. `remember` still applies per workspace repo identity on the main-process path.

The pending reminder count and overview chip use `UsageReport.unassignedWorkspaceCount`, not `unassignedEventCount`. Excel export still reports event rows in `待归属条数`.

## Scroll and focus

The sidebar nav and the main column set `scrollbarGutter: 'stable'` and use the `scrollable` class. The thumb appears on hover of `.scrollable`.

After toggling a row, `useLedgerPrototype` focuses `[data-expand-key="..."]` on the next animation frame. Sidebar Home and End move focus among `[data-project-id]` buttons. Visible focus uses the `:focus-visible` outline in `index.css`.

## Text and names

Project, tool, and model names are text nodes. The sidebar mark shows `projectInitial`: the first character of the segment after the last `/`, uppercased. A name without `/` uses its own first character. `全部` stays `全`. Each sidebar project row has a hover tip from `sidebarTipLines` in `sidebar-tip.ts`.

## Don't

- Do not add a toast system, a skeleton library, or `@dnd-kit`. Feedback is `App.useApp()`. The table is not a sortable tree.
- Do not put a button inside a button. Expand, copy, sidebar, and dialog actions are separate buttons.
- Do not compute a second total in the component. Read `record.totals` or `ledger.totals`.
