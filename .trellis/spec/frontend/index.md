# Frontend Guidelines

Executable conventions for the frozen usage-ledger renderer. Product behavior stays in `docs/PRD.md`. Placement stays in `docs/project-structure.md`. These files describe the code under `src/renderer/` as frozen by blueprint item A2.

## Tech Stack

- Electron window, React 18.3, Vite renderer root `src/renderer`
- TypeScript strict mode, including `verbatimModuleSyntax` and `noUncheckedIndexedAccess`
- Ant Design 6.7 for controls and theme; Tailwind CSS 4 for layout
- One screen: `src/renderer/features/usage-ledger/`
- TanStack Query client is mounted in `src/renderer/app/App.tsx`. No `useQuery` or `useMutation` exists yet

## Documentation Files

| File | What it freezes | Priority |
| --- | --- | --- |
| [ui-libraries.md](./ui-libraries.md) | Providers, Ant Design, Tailwind, theme | Must read |
| [directory-structure.md](./directory-structure.md) | Where a new renderer file goes | Must read |
| [components.md](./components.md) | Ledger table, dialogs, missing amounts, scroll | Must read |
| [ledger-presentation.md](./ledger-presentation.md) | Live report tree, exclusion copy, duration cells, title-bar icons | Must read |
| [state-management.md](./state-management.md) | Theme, prototype state, local preferences | Must read |
| [hooks.md](./hooks.md) | The three hooks that exist | Must read |
| [ipc-electron.md](./ipc-electron.md) | `window.api` window controls and the title bar | Must read |
| [electron-browser-api-restrictions.md](./electron-browser-api-restrictions.md) | Dialogs and clipboard actually used | Must read |
| [css-design.md](./css-design.md) | `index.css`, content theme, drag region | Reference |
| [type-safety.md](./type-safety.md) | Imports, aliases, assertions | Reference |
| [react-pitfalls.md](./react-pitfalls.md) | Patterns already in this screen | Reference |
| [quality.md](./quality.md) | `typecheck` and `lint` | Reference |

## Core Rules

| Rule | Where |
| --- | --- |
| Ant Design owns controls. Tailwind owns layout. | [ui-libraries.md](./ui-libraries.md) |
| Feature code stays in `features/usage-ledger/` until a second feature needs it | [directory-structure.md](./directory-structure.md) |
| A missing amount is `null` and renders `—`. It is not `0`. Unsupported duration renders `不适用`. | [components.md](./components.md), [ledger-presentation.md](./ledger-presentation.md) |
| The live ledger is `presentReport`. Excluded paths stay visible and marked. | [ledger-presentation.md](./ledger-presentation.md) |
| The ledger view is built in `build-ledger.ts`, not in JSX. | [state-management.md](./state-management.md) |
| Renderer code does not import `electron`, `fs`, or SQLite | [ipc-electron.md](./ipc-electron.md) |
| Feedback goes through `App.useApp()`, never `alert`, `confirm`, or `prompt` | [electron-browser-api-restrictions.md](./electron-browser-api-restrictions.md) |
| `import type` for types. No non-null assertion. | [type-safety.md](./type-safety.md) |

## What this screen is

`UsageLedgerScreen` reads one report query through `useLedgerReport` and renders it with `presentReport`. It does not collect logs, open SQLite, or build the workbook. `sample-data.ts` and `build-ledger.ts` remain for the prototype builder tests. They do not feed this screen. Live totals, session rows, excluded paths, and duration cells are specified in [ledger-presentation.md](./ledger-presentation.md).

## Renderer shape

```text
src/renderer/main.tsx
  -> styles/index.css
  -> app/App.tsx
       StyleProvider layer
         ThemeModeProvider
           ConfigProvider theme={createLedgerTheme}
             AntdApp
               QueryClientProvider
                 features/usage-ledger/UsageLedgerScreen
```

`window.api` is optional at runtime. The Vite page can open in a browser, where window buttons only show a message and the ledger says it is not connected to the main process. In Electron, preload exposes `api.window.minimize`, `toggleMaximize`, `close`, and `api.report.query`.
