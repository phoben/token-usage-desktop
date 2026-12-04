# Quality

Commands that exist today, from the root `package.json`:

```powershell
pnpm run typecheck
pnpm run lint
pnpm test
```

`typecheck` is `tsc --noEmit`. `lint` is `eslint .`. `test` is `tsx --test` on `src/renderer/features/usage-ledger/build-ledger.test.ts`. `tsx` is pinned at `4.23.15` and runs Node's built-in test runner, which is how extensionless TypeScript imports in this repo resolve. ESLint uses `typescript-eslint` recommended rules plus `react-hooks/rules-of-hooks` and `react-hooks/exhaustive-deps` as errors. `.trellis/` is ignored by ESLint, so these spec files are not linted.

Put a new unit test beside the module it checks, named `*.test.ts`. The existing test fails when a date without the sample day returns zeroes instead of `totals: null`. Do not add Vitest, a coverage script, or an end-to-end runner here. Those layers are not set up. Installer and tray checks belong to later blueprint items.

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

A task that changes what the user can see is not done until the acceptance record includes a screenshot of the running window. Put it in the task directory `evidence/screenshots/`. Unit tests and `typecheck` do not replace it. See [交付证据与校验约定](../guides/workflow-delivery-evidence.md).

## Don't

- Do not add `any` to silence the sample types.
- Do not weaken `exhaustive-deps` for `buildLedger` or the theme media query.
- Do not introduce a second package manager. This repo uses pnpm.
