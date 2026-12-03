# UI Libraries

Executable contract for the renderer UI stack. Product behavior stays in `docs/PRD.md`. File placement stays in `docs/project-structure.md`. This file wins over the template notes in `css-design.md` and `directory-structure.md` when they disagree about paths, Tailwind setup, or a second component kit.

## 1. Scope / Trigger

Apply this contract when a change:

- Adds or restyles a renderer screen
- Chooses a control, icon set, date library, or theme token
- Changes `src/renderer/app/App.tsx` or `src/renderer/styles/index.css`
- Bumps `react`, `react-dom`, `antd`, `@ant-design/cssinjs`, `tailwindcss`, or `@tailwindcss/vite`

## 2. Signatures

Pinned versions in the root `package.json`. Do not float these to "latest".

| Package | Version | Role |
| --- | --- | --- |
| `react`, `react-dom` | `18.3.1` | Renderer runtime. Stay on React 18. |
| `@types/react` | `18.3.32` | Matches React 18. |
| `@types/react-dom` | `18.3.7` | Matches React 18. |
| `antd` | `6.7.2` | Interactive components and theme. Peer range accepts React 18. |
| `@ant-design/cssinjs` | `2.1.2` | Direct dependency. `StyleProvider` is imported from here. |
| `tailwindcss`, `@tailwindcss/vite` | `4.3.5` | Layout utilities. Vite plugin, not a `tailwind.config.js`. |
| `@tanstack/react-query` | `5.108.4` | Server-state client. Wrapped inside the UI providers. |

Root provider tree in `src/renderer/app/App.tsx`:

```tsx
<StyleProvider layer>
  <ConfigProvider>
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  </ConfigProvider>
</StyleProvider>
```

`StyleProvider` comes from `@ant-design/cssinjs`. `ConfigProvider` comes from `antd`. `layer` is the boolean prop that emits Ant Design styles into `@layer antd`.

CSS entry, imported once from `src/renderer/main.tsx`:

```css
/* src/renderer/styles/index.css */
@layer theme, base, antd, components, utilities;

@import "tailwindcss";
```

`vite.renderer.config.ts` registers `@tailwindcss/vite` next to `@vitejs/plugin-react`. There is no `tailwind.config.js`.

## 3. Contracts

**Who owns which style**

| Concern | Owner | Do |
| --- | --- | --- |
| Buttons, inputs, select, table, date range, tag, progress, modal, message | Ant Design | Use the component. Theme it with `ConfigProvider` `theme`. |
| Page layout, spacing, alignment, overflow, sizing | Tailwind utilities | Classes such as `flex`, `gap-4`, `h-screen`, `min-w-0`, `px-6`. |
| Feature screens | `src/renderer/features/<feature>/` | Keep the component, its query hook, and private state together. |
| Cross-feature chrome | `src/renderer/app/` or `src/renderer/components/` | Extract only after a second feature uses it. |

PRD interaction set, until a reviewed prototype replaces it: `Table` with expandable rows and a fixed header, `DatePicker.RangePicker`, `Select`, `Tag`, `Progress`, `Modal`. Do not build a replacement table or date control.

**Theme.** Component color, radius, and font are Ant Design theme tokens on `ConfigProvider`. Do not add the template HSL palette in `css-design.md` as a second source of color.

**Locale.** Product copy language is not locked. Do not add `ConfigProvider` `locale`, or a second i18n library, until that choice is confirmed.

**Dates and icons.** `DatePicker` values are `dayjs` values; `dayjs` is already pulled in by `antd`. Icons come from `@ant-design/icons`. Do not add `moment`, `date-fns`, Lucide, or `react-icons` without an explicit dependency decision.

**Feedback context.** `message`, `notification`, and `Modal.confirm` do not see `ConfigProvider` unless they are called through `App.useApp()`. Before the first such call, insert `App` from `antd` directly inside `ConfigProvider` and keep `QueryClientProvider` inside it.

**Text.** Project names and model names render as text children of Ant Design components. Do not pass them through `dangerouslySetInnerHTML`.

**Prototype boundary.** Oil UI stays in `.oil-ui/` and prototype docs. The production renderer does not import it.

## 4. Validation & Error Matrix

| Condition | What goes wrong |
| --- | --- |
| `StyleProvider` omitted, or `layer` not set | Tailwind utilities and Ant Design rules fight. Preflight or utilities override component styles unpredictably. |
| `ConfigProvider` placed outside `StyleProvider` | Icon styles miss the layer update Ant Design requires when `layer` is on. |
| `antd/dist/reset.css` imported with no layer | Unlayered reset beats the lowered Ant Design styles. |
| A `tailwind.config.js` color map, or utilities like `bg-blue-500` on `Button` | Two visual systems. Layout classes on a wrapper are fine; recoloring a control is not. |
| React bumped to 19, or `antd` bumped off the 6.7 line, without editing this file | The React 18 pin and the peer story drift from the PRD. |
| `@ant-design/cssinjs` removed because it is also a transitive dependency | The direct import of `StyleProvider` is no longer an explicit, version-locked contract. |
| `window.alert`, `window.confirm`, or `window.prompt` | Blocked in Electron. Use Ant Design feedback inside `App`. |
| New table, select, or date control written by hand | Diverges from the PRD interaction set and the shared theme. |

## 5. Good / Base / Bad Cases

- **Good.** A ledger screen composes `Table`, `Select`, and `DatePicker.RangePicker`, lays the toolbar out with Tailwind, and leaves colors to `ConfigProvider`.
- **Base.** The current shell renders an empty `div` with `h-screen` inside `StyleProvider`, `ConfigProvider`, and `QueryClientProvider`. No feature screen yet. That satisfies the provider and CSS contracts, and it is not a product UI.
- **Bad.** A feature imports a second component kit, or copies `src/renderer/src/styles/tokens.css` from the template and points Tailwind v3 `theme.extend.colors` at it.

## 6. Tests Required

`package.json` has no component test runner yet. Until one exists, a UI-library change is checked by:

- `pnpm run typecheck` passes with the provider imports in `App.tsx`.
- `pnpm run build` emits the renderer CSS from `src/renderer/styles/index.css`.

The first feature screen adds a renderer test that asserts all of the following:

- The tree still mounts `StyleProvider` with `layer` and `ConfigProvider`.
- The screen uses the Ant Design control named in the PRD for that interaction.
- Visible project and model names are text, not HTML.
- The test does not call `alert`, `confirm`, or `prompt`.

## 7. Wrong vs Correct

#### Wrong

```tsx
import 'antd/dist/reset.css'

export function App(): ReactElement {
  return (
    <ConfigProvider>
      <button className="bg-blue-600 text-white" onClick={() => window.confirm('Export?')}>
        Export
      </button>
    </ConfigProvider>
  )
}
```

#### Correct

```tsx
import type { ReactElement } from 'react'
import { StyleProvider } from '@ant-design/cssinjs'
import { ConfigProvider, Button } from 'antd'

export function ExportAction(): ReactElement {
  return (
    <StyleProvider layer>
      <ConfigProvider>
        <div className="flex justify-end gap-3">
          <Button type="primary">Export</Button>
        </div>
      </ConfigProvider>
    </StyleProvider>
  )
}
```

The correct snippet shows the library boundary only. The real root stays in `App.tsx`, so `StyleProvider` is not repeated around every feature.

## Design Decision: Ant Design for controls, Tailwind for layout

**Context.** The screen needs a table with expandable rows, a fixed header, a date range, select, tags, progress, and modal. Maintaining those controls by hand costs more than it saves. Oil UI is the prototype tool and is not a production dependency.

**Options considered.**

1. Hand-built controls plus a CSS-variable palette.
2. shadcn/ui or another headless kit, which the template `css-design.md` mentions.
3. Ant Design 6 on React 18, with Tailwind 4 limited to layout.

**Decision.** Option 3. Ant Design 6 declares `react >= 18`, which matches the PRD. Tailwind 4 coexists by declaring layer order and enabling `StyleProvider` `layer`, as described in the Ant Design style-compatibility guide. A second kit would split theme and focus behavior.

**Extensibility.** Add a screen under `src/renderer/features/<feature>/`. Change appearance through `ConfigProvider` `theme`. If a control is outside the PRD set, confirm the dependency before adding a package.

## Don't

- Do not create `src/renderer/src/styles/` or `tailwind.config.js`. The entry is `src/renderer/styles/index.css`.
- Do not restyle Ant Design internals with `:global`, `!important`, or BEM classes aimed at `.ant-*`.
- Do not treat CSS Modules as the default styling path. A feature-local CSS file is allowed only for a layout problem Tailwind and `ConfigProvider` cannot express.
