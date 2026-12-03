# Hooks

The renderer has three hooks. Do not add the template query or mutation hooks until a real contract exists.

## useThemeMode

Defined in `src/renderer/app/useThemeMode.tsx`. Returns the controller from `ThemeModeProvider`. Call it from the title bar and from `ThemedShell`.

The `cycle` callback closes over the next mode calculated in the same `useMemo`. It writes `ledger-theme` and swallows storage errors.

## useLedgerPrototype

Defined in `src/renderer/features/usage-ledger/useLedgerPrototype.ts`. Call it once from `UsageLedgerScreen`.

It derives `ledger` with `useMemo` from projects, filters, and whether the selected range includes `sampleDay`. Date objects passed to `buildLedger` are not rebuilt inside the table.

State updates that depend on the previous value use the functional form: expanded keys, selected assignment ids, and the startup flag.

`toggleExpanded` schedules focus with `requestAnimationFrame`. That callback reads the DOM; it is not stored in React state.

## useSidebarFrame

Defined in `useSidebarFrame.ts`. It subscribes to the narrow-window media query with `useSyncExternalStore`. The server snapshot returns `false`, so the first client render may widen the sidebar. Keep that subscription in this hook rather than reading `window.innerWidth` during render.

`dragTo` and `nudge` no-op while `narrowWindow` is true.

## Query hooks

`QueryClientProvider` is mounted. There is no `useQuery`, `useMutation`, query key, or IPC subscription hook. A future report hook belongs next to the feature that calls it, takes a typed contract from `@shared/contracts/`, and leaves sample cloning inside `useLedgerPrototype` until that replacement is the task.

## Don't

- Do not create `src/renderer/hooks/` for these three hooks.
- Do not copy an optimistic-update example into the ledger. Assignment updates the local sample arrays directly.
- Do not put `useApp()` in a hook that renders above `AntdApp`.
