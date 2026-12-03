# React Patterns in This Screen

These are the patterns the frozen screen already uses.

## Derived objects stay in useMemo

`useLedgerPrototype` memoizes `buildLedger(...)`. `ThemedShell` memoizes `createLedgerTheme(resolved)`. Do not call `buildLedger` or build a fresh theme object during render without `useMemo` if the result is passed to a hook or to Ant Design `theme`.

Filter and date changes belong in state. The table receives the memoized `LedgerView`.

## Functional updates

Expanded keys, the assignment selection set, and the startup flag update from the previous state:

```ts
setExpandedKeys((current) =>
  current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
)
```

A `Set` stored in state is replaced with a new `Set`. Do not mutate the set held by React.

## App context

`const { message, modal } = App.useApp()` works only under `AntdApp`. `TokenAmount`, `TitleBar`, and `useLedgerPrototype` are descendants of that provider. A component rendered beside `AntdApp` cannot call it.

## Missing values

A date with no sample sets `hasSample` to false. `buildLedger` then returns `totals: null` and empty records. Components pass that `null` through. Do not coerce it with `value ?? 0` before `TokenAmount`.

`DatePicker.RangePicker` `onChange` can deliver null endpoints. `ReportToolbar` returns early unless both ends are present.

## Focus after expand

The expand handler updates state and then focuses the same button on the next frame. Do not read the new DOM during the click handler.

## Theme subscription

`useThemeMode` subscribes to `prefers-color-scheme` in `useLayoutEffect` when the mode is `system`. Do not read `matchMedia` once during module init and ignore later changes.

## Don't

- Do not store a callback in `useState`.
- Do not add a chat-hook or list-virtualizer pattern from the old template. This screen does not have one.
- Do not reset prototype state in an effect on every render. The sample is the initial `useState` value, so a reload restores it.
