# Type Safety

`tsconfig.json` is strict. Renderer code also follows `verbatimModuleSyntax`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noUnusedLocals`, and `noUnusedParameters`.

## Imports

```ts
import type { ReactElement } from 'react'
import type { LedgerView } from './types'
import type { DesktopApi } from '@shared/contracts/desktop-api'
import { buildLedger } from './build-ledger'
```

Type-only imports use `import type`. The `@shared/*` alias points at `src/shared/*` from both TypeScript and `vite.renderer.config.ts`.

## Where types live

| Types | File |
| --- | --- |
| Ledger rows, totals, filters' view model | `src/renderer/features/usage-ledger/types.ts` |
| Theme mode | `src/renderer/app/useThemeMode.tsx` |
| Window bridge | `src/shared/contracts/desktop-api.ts` and `window-channels.ts` |

Feature props are declared next to the component as a `type`, not exported unless another file imports them. `ToolIconName`, `DateKey`, and the option lists are local unions or `as const` arrays. There is no Zod schema.

## Assertions

Do not use the non-null assertion operator.

Nullable amounts stay `number | null`. Index access goes through a check, as `moveProjectUsage` does for `source?.tools[0]`.

The one assertion in the title bar is after a runtime test:

```ts
const candidate: unknown = window.api
if (typeof candidate !== 'object' || candidate === null || !('window' in candidate)) {
  return null
}
return candidate as DesktopApi
```

Do not widen that assertion to a general `window as Window & { api: DesktopApi }` at module scope. The browser dev server does not provide `api`.

## Return types

Exported components and hooks annotate their return type: `ReactElement`, `LedgerPrototype`, `SidebarFrame`, `ThemeConfig`. Follow that on new exports in these directories.

## Don't

- Do not import renderer types into `src/main` or `src/preload`.
- Do not type a missing metric as `number` and pass `0`.
- Do not add a path alias other than `@shared/*` unless the Vite config and `tsconfig.json` change together.
