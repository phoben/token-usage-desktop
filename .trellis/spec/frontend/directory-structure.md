# Directory Structure

The renderer is one Vite root at `src/renderer`. There is no `src/renderer/src/` directory.

## Frozen tree

```text
src/renderer/
├── index.html
├── main.tsx
├── env.d.ts
├── assets/                         # app, Codex, and Claude Code SVGs
├── app/
│   ├── App.tsx                     # providers and the one screen
│   ├── theme.ts                    # createLedgerTheme
│   └── useThemeMode.tsx
├── styles/
│   └── index.css                   # the only CSS entry
└── features/
    └── usage-ledger/               # the frozen screen, flat files
        ├── UsageLedgerScreen.tsx
        ├── *Dialog.tsx
        ├── useLedgerPrototype.ts
        ├── useSidebarFrame.ts
        ├── sample-data.ts
        ├── build-ledger.ts
        ├── date-range.ts
        ├── format.ts
        ├── sidebar-layout.ts
        ├── types.ts
        └── icons.tsx
```

`src/renderer/components/` does not exist. Do not create it for a component used only by the ledger.

## Where a new file goes

| Change | Path | Boundary |
| --- | --- | --- |
| Another control on this screen | `src/renderer/features/usage-ledger/` | Keep its state next to `useLedgerPrototype` or in a hook in the same directory. |
| Shell, providers, or theme | `src/renderer/app/` | No feature data and no sample rows. |
| A second product screen | `src/renderer/features/<feature>/` | Extract a shared component only after that second feature uses it. |
| IPC types | `src/shared/contracts/` | Renderer imports them through `@shared/*`. It does not import `src/preload` or `src/main`. |
| Sample rows | `sample-data.ts` | The frozen prototype's only data source. A formal report query replaces this later; do not start that replacement from a visual edit. |

## Names

| Kind | Pattern | Example |
| --- | --- | --- |
| React component | PascalCase file | `LedgerTable.tsx` |
| Hook | `useXxx.ts` or `useXxx.tsx` when it renders a provider | `useSidebarFrame.ts`, `useThemeMode.tsx` |
| Non-component module | kebab-case | `build-ledger.ts`, `date-range.ts` |
| Types used by the feature | `types.ts` in the feature | `LedgerView` |

There is no `index.ts` barrel in the feature. Import the module that owns the symbol.

## Imports

```ts
import { UsageLedgerScreen } from '../features/usage-ledger/UsageLedgerScreen'
import type { DesktopApi } from '@shared/contracts/desktop-api'
```

`@shared/*` is declared in `tsconfig.json` and aliased in `vite.renderer.config.ts`. Feature files import their siblings with `./`.

Do not add a `modules/` tree beside `features/`. Do not add Zod schemas for UI enums; the frozen options are `as const` arrays in `sample-data.ts`.
