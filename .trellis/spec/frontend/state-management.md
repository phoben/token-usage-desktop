# State Management

There is no router, tab model, or auth context. The renderer shows `UsageLedgerScreen` only.

## Theme

`ThemeModeProvider` in `src/renderer/app/useThemeMode.tsx` is the only React context.

| Field | Contract |
| --- | --- |
| `mode` | `'light' \| 'dark' \| 'system'` |
| Storage key | `ledger-theme` |
| Default when missing or unreadable | `system` |
| `resolved` | `system` follows `(prefers-color-scheme: dark)`; the other modes return themselves |
| DOM | `document.documentElement.dataset.contentTheme` is `resolved` |

`useThemeMode()` throws if it is called outside the provider. The title-bar theme button opens a dropdown with `浅色`, `深色`, and `自动`. `自动` stores `system`. The menu uses `theme.setMode`.

## Report ledger

`useLedgerReport` holds the mounted screen. Filters, the date range, expanded keys, and dialog flags stay in the renderer. Totals come from `presentReport` over the `UsageReport` returned by `report.query`. The query has no expand argument. Confirming an assignment, toggling startup, or exporting shows a message and does not write the ledger.

`useLedgerPrototype` still holds the old sample interaction for `build-ledger.ts` tests. The mounted screen does not call it.

## Prototype ledger

`useLedgerPrototype` holds the frozen sample interaction in `useState`:

- cloned projects and assignment records
- project, tool, and model filters, defaulting to `'all'`
- date selection from `initialDateSelection` (`今天 · 12月3日`)
- expanded row keys, dialog open flags, startup flag, selection, target, and remember flag

`buildLedger` is the only function that turns those values into `LedgerView`. The screen does not reduce token totals in JSX. Assignment moves numbers with `moveProjectUsage` inside the hook, then shows `message.success('归属已更新，整体总量不变')`. Refreshing the page rebuilds the sample from `cloneSampleProjects()` and `cloneSampleAssignments()`.

`rememberWorkspace` only changes the confirm sentence. It does not write a mapping.

`startupEnabled` only changes the settings switch. It does not call the main process.

## Sidebar frame

`useSidebarFrame` owns width. Constants live in `sidebar-layout.ts`.

| Key | Meaning |
| --- | --- |
| `ledger-sidebar-width` | Expanded width, clamped to 252–320, default 280 |
| `ledger-sidebar-collapsed` | `'1'` or `'0'` |

A window at `max-width: 1079px` forces the 72px sidebar and ignores drag and keyboard nudge. Below the expanded minimum, nudge or drag stores the collapsed flag. Storage failures are caught and ignored; the in-memory value remains.

## Server state

`App.tsx` creates one `QueryClient` and passes it to `QueryClientProvider`. No feature calls `useQuery`. Do not add a query that reads files, SQL, or an invented IPC channel from the renderer. A later report query has to come with a shared contract and a main-process handler.

## Don't

- Do not add login, session, or tab context. The product is a local single page.
- Do not mirror the sample into `localStorage`. Only theme and sidebar frame are persisted.
- Do not treat settings copy about tray or startup as stored preferences.
