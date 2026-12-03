# CSS

One stylesheet: `src/renderer/styles/index.css`. Tailwind utilities do the rest. There is no `tailwind.config.js`, no CSS Modules, and no BEM layer.

## Layer order

```css
@layer theme, base, antd, components, utilities;

@import "tailwindcss";
```

Ant Design must stay in `@layer antd` via `StyleProvider layer`. Do not import `antd/dist/reset.css`.

## Two surfaces

`:root` holds the dark chrome: `--chrome`, `--chrome-text`, `--focus`, `--warn`, `--success`.

`html[data-content-theme='dark']` and `html[data-content-theme='light']` hold the content tokens: `--bg`, `--surface`, `--surface-warm`, `--fg`, `--muted`, `--line`, `--info`. `ThemedShell` writes `data-content-theme` from the resolved theme.

The title bar and sidebar use the chrome hex values directly (`bg-[#07080a]`, `text-[#f9f9f9]`). The main column uses `bg-[var(--surface-warm)]` and `text-[var(--fg)]`. A content theme switch therefore leaves the chrome dark.

Ant Design component colors are not duplicated here. They come from `createLedgerTheme`.

## Component classes

These classes exist because Tailwind cannot express them:

| Class | Why |
| --- | --- |
| `.ledger-titlebar` | `-webkit-app-region: drag` |
| `.ledger-no-drag` | `-webkit-app-region: no-drag` |
| `.project-list` | `container-type: inline-size` on the sidebar nav |
| `.project-row`, `.project-title`, `.project-today` | One-line sidebar item; title and today value fade with the container width |
| `.token-amount` | Copy affordance. Hover and active styles. Motion is removed under `prefers-reduced-motion` |
| `.scrollable` | Scrollbar thumb appears on hover |

`:focus-visible` uses `outline: 2px solid var(--focus)`.

## Layout that stays in Tailwind

The screen is `flex h-screen`. The sidebar width is an inline style from `useSidebarFrame`, not a CSS variable. Breakpoints used by the frozen screen:

| Width | Behavior |
| --- | --- |
| `max-width: 1079px` | Hook collapses the sidebar. The separator is not rendered. |
| `max-[1050px]` | Metric strip becomes two columns. |
| `max-[760px]` | Title-bar tagline hides, export button becomes full width, window buttons get narrower. |

## Don't

- Do not add a second token file or a HSL palette for Tailwind color utilities.
- Do not target `.ant-table` or `.ant-modal` from this stylesheet to restyle controls. Table cell padding is set with `onCell` styles in `LedgerTable.tsx`, and modal body styles use the `Modal` `styles` prop.
