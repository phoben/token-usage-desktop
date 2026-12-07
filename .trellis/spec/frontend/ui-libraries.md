# UI Libraries

Executable contract for the frozen renderer. Product behavior stays in `docs/PRD.md`. File placement stays in `docs/project-structure.md`.

## 1. Scope / Trigger

Apply this when a change:

- Adds or restyles a renderer screen
- Chooses a control, icon, date value, or theme token
- Edits `src/renderer/app/App.tsx`, `src/renderer/app/theme.ts`, or `src/renderer/styles/index.css`
- Bumps `react`, `react-dom`, `antd`, `@ant-design/cssinjs`, `tailwindcss`, or `@tailwindcss/vite`

## 2. Signatures

Pinned versions in the root `package.json`. Do not float these to latest.

| Package | Version | Role |
| --- | --- | --- |
| `react`, `react-dom` | `18.3.1` | Renderer runtime. Stay on React 18. |
| `lucide-react` | `1.87.0` | Title-bar theme and settings icons only. Import the two named icons. |
| `@types/react` | `18.3.32` | Matches React 18. |
| `@types/react-dom` | `18.3.7` | Matches React 18. |
| `antd` | `6.7.2` | Controls and theme. |
| `@ant-design/cssinjs` | `2.1.2` | Direct dependency. `StyleProvider` is imported from here. |
| `tailwindcss`, `@tailwindcss/vite` | `4.3.5` | Layout utilities. There is no `tailwind.config.js`. |
| `@tanstack/react-query` | `5.108.4` | Client is mounted. No query hook calls it yet. |
| `tw-animate-css` | `1.4.0` | Imported once in `styles/index.css`. Fade/slide utilities for ledger view transitions. |
| `@number-flow/react` | `0.6.2` | Digit flip in `TokenAmount`. Wrap ledger main content in `NumberFlowGroup`. |
| `react-transition-group` | `4.4.5` | `LedgerViewTransition` out-in fade when sidebar scope changes. |

Root in `src/renderer/app/App.tsx`:

```tsx
<StyleProvider layer>
  <ThemeModeProvider>
    <ConfigProvider theme={createLedgerTheme(resolved)}>
      <AntdApp>
        <QueryClientProvider client={queryClient}>
          <UsageLedgerScreen />
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>
  </ThemeModeProvider>
</StyleProvider>
```

`resolved` is `'light' | 'dark'` from `useThemeMode`. `createLedgerTheme` lives in `src/renderer/app/theme.ts`. `ThemedShell` also sets `document.documentElement.dataset.contentTheme`.

CSS entry, imported once from `src/renderer/main.tsx`:

```css
@layer theme, base, antd, components, utilities;

@import "tailwindcss";
@import "tw-animate-css";
```

`vite.renderer.config.ts` registers `@tailwindcss/vite` beside `@vitejs/plugin-react`.

## 3. Contracts

| Concern | Owner | Frozen usage |
| --- | --- | --- |
| Table, date range, select, tag, modal, button, checkbox, switch, tooltip | Ant Design | `LedgerTable`, `ReportToolbar`, `AssignmentDialog`, `SettingsDialog`, `ProjectSidebar` |
| Page layout, spacing, overflow, responsive width | Tailwind utilities | Classes on the screen shell, toolbar, and sidebar |
| Theme tokens for Ant Design | `createLedgerTheme` | `theme.defaultAlgorithm` or `theme.darkAlgorithm`, plus component tokens for Button, Table, Modal, Select |
| Content colors outside Ant Design | CSS variables in `styles/index.css` | `var(--fg)`, `var(--surface)`, `var(--line)`, and the chrome variables |
| Icons drawn by this app | `features/usage-ledger/icons.tsx`, `agent-icon-assets.ts`, `src/renderer/assets/agent-icons/`, selected SVG | UI stroke icons in `icons.tsx`; tool/agent marks via `ToolGlyph` + Orca PNG bundle (see backend `tool-source-adapter.md` §10). Title-bar theme and settings use `Contrast` and `Settings` from `lucide-react`. The GitHub link uses `GitHubIcon` from `icons.tsx`. `@ant-design/icons` is not a dependency. |
| Dates | `dayjs` | `date-range.ts` and `ReportToolbar.tsx` import `dayjs` directly. It is not listed in `package.json`; it currently resolves because `antd` depends on it. |

`StyleProvider` `layer` emits Ant Design styles into `@layer antd`.

Feedback uses `App.useApp()` from inside `AntdApp`: `message.success`, `message.warning`, `message.info`, `modal.confirm`, and `modal.info`.

Project names, model names, and tool names are React text. Nothing in the renderer uses `dangerouslySetInnerHTML`.

The screen does not use `Progress`. Do not add it to match an older template list.

Chrome (title bar and sidebar) stays on the dark `--chrome` background in both content themes. Only the main surface follows `data-content-theme`.

## 4. Validation & Error Matrix

| Condition | What goes wrong |
| --- | --- |
| `StyleProvider` omitted, or `layer` not set | Tailwind utilities and Ant Design rules fight. |
| `ConfigProvider` placed outside `StyleProvider` | Layered Ant Design icons miss the required update. |
| `antd/dist/reset.css` imported with no layer | The unlayered reset beats the lowered component styles. |
| `message` or `Modal.confirm` imported as static methods | They ignore `ConfigProvider`. The frozen call sites use `App.useApp()`. |
| `window.alert`, `window.confirm`, or `window.prompt` | Not used. Electron blocks them. |
| A second component kit, or `bg-blue-500` painted onto an Ant Design button | Two visual systems. Layout classes on a wrapper are fine. |
| `@ant-design/icons`, `moment`, `date-fns`, Lucide, or `react-icons` added | New dependency. The frozen screen does not use them. |
| React bumped to 19, or `antd` bumped off 6.7, without editing this file | The pin drifts from the package that the screen was frozen against. |

## 5. Good / Base / Bad Cases

- **Good.** A change composes the existing Ant Design controls, lays them out with Tailwind, and takes color from `createLedgerTheme` or the content-theme variables.
- **Base.** `UsageLedgerScreen` is the frozen screen: `Table`, `DatePicker.RangePicker`, `Select`, `Tag`, `Modal`, `Button`, `Checkbox`, `Switch`, `Tooltip`, local icons, and `App.useApp()`.
- **Bad.** A new table or date control written by hand, a static `Modal.confirm`, or a palette copied from the old template into `tailwind.config.js`.

## 6. Tests Required

`pnpm test` runs the ledger behavior tests. A UI-library change is also checked by:

- `pnpm run typecheck`
- `pnpm run lint`
- Opening the renderer and exercising the control that changed

There is no component test runner beyond that command. Do not report a browser or end-to-end suite as passed.

## 7. Wrong vs Correct

#### Wrong

```tsx
import 'antd/dist/reset.css'
import { Modal } from 'antd'

export function ExportAction(): ReactElement {
  return (
    <button className="bg-blue-600 text-white" onClick={() => Modal.confirm({ title: 'Export?' })}>
      Export
    </button>
  )
}
```

#### Correct

```tsx
import { App, Button } from 'antd'

export function ExportAction(): ReactElement {
  const { modal } = App.useApp()
  return (
    <div className="flex justify-end">
      <Button
        onClick={() => {
          modal.info({ title: '导出当前范围', okText: '知道了' })
        }}
      >
        导出当前范围
      </Button>
    </div>
  )
}
```

`App.useApp()` only works under the `AntdApp` already mounted in `App.tsx`. Do not wrap every feature in another `StyleProvider`.

## Design Decision: Ant Design for controls, Tailwind for layout

**Context.** The frozen screen needs a table, date range, selects, tags, modals, and a custom title bar. Oil UI is not a production dependency.

**Decision.** Ant Design 6 on React 18 supplies the controls. `createLedgerTheme` supplies their color, radius, and font. Tailwind 4 supplies layout. Local SVG components supply the product icons. Content surfaces use the CSS variables toggled by `data-content-theme`.

**Extensibility.** Add a later screen under `src/renderer/features/<feature>/`. Change Ant Design appearance through `createLedgerTheme`. A new package needs an explicit dependency decision.

## Don't

- Do not create `src/renderer/src/styles/` or `tailwind.config.js`.
- Do not restyle `.ant-*` with `:global`, `!important`, or BEM.
- Do not add `@ant-design/icons` for icons this screen already draws in `icons.tsx`.
- Do not treat the mounted `QueryClient` as permission to fetch from the renderer.
