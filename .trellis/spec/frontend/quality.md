# Quality

Commands that exist today, from the root `package.json`:

```powershell
pnpm run typecheck
pnpm run lint
```

`typecheck` is `tsc --noEmit`. `lint` is `eslint .`. ESLint uses `typescript-eslint` recommended rules plus `react-hooks/rules-of-hooks` and `react-hooks/exhaustive-deps` as errors. `.trellis/` is ignored by ESLint, so these spec files are not linted.

There is no `test` script. Do not report a frontend test as passed. Adding the runner is blueprint item A5, and it depends on the repository decision in A3.

## Compiler rules that the renderer already follows

- `strict`
- `verbatimModuleSyntax`
- `noUncheckedIndexedAccess`
- `exactOptionalPropertyTypes`
- `noUnusedLocals` and `noUnusedParameters`
- `noFallthroughCasesInSwitch`

No non-null assertion. No unused import left behind to satisfy a guess about a future query.

## Checks for a ledger change

- Missing amounts still render `—` when the range or filter excludes the sample.
- Totals still come from `build-ledger.ts`.
- Names render as text.
- `window.alert`, `window.confirm`, and `window.prompt` stay unused.
- A new IPC method is reflected in `DesktopApi`, the preload bridge, and the main handler together. The window handlers still reject arguments.

`pnpm run build` is the production bundle check when the change touches Vite or CSS entry wiring. It is not a substitute for looking at the screen.

## Don't

- Do not add `any` to silence the sample types.
- Do not weaken `exhaustive-deps` for `buildLedger` or the theme media query.
- Do not introduce a second package manager. This repo uses pnpm.
