# IPC and the Title Bar

The renderer may call the window bridge and `report.query`. It does not receive a general IPC client or a raw database handle.

## 1. Scope / Trigger

Apply this when a change:

- Calls `window.api`
- Adds a preload method or a `src/shared/contracts/` type
- Changes the custom title bar drag region
- Touches `src/main/ipc/window.ts` or `src/preload/index.ts`

The renderer does not receive logging, raw SQLite, export, startup, or tray methods. `report.query` is the one ledger read.

## 2. Signatures

```ts
// src/shared/contracts/desktop-api.ts
export type DesktopApi = {
  window: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<void>
    close: () => Promise<void>
  }
  report: {
    query: (request: ReportQuery) => Promise<UsageReport>
  }
}
```

```ts
// src/shared/contracts/window-channels.ts
export const windowChannels = {
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggleMaximize',
  close: 'window:close',
} as const
```

Preload exposes that object as `window.api` through `contextBridge`. Each window method is `ipcRenderer.invoke` with the matching channel and no arguments. `report.query` sends one `ReportQuery` on `report:query`.

The main process rejects any argument on the window channels:

```ts
function assertNoPayload(args: readonly unknown[]): void {
  if (args.length > 0) {
    throw new Error('窗口操作不接受参数')
  }
}
```

`minimize` and `close` call the sender's `BrowserWindow`. `toggleMaximize` maximizes or unmaximizes that window. A missing or destroyed window returns without throwing.

`BrowserWindow` is frameless (`frame: false`), sandboxed, with context isolation on and Node integration off. `Menu.setApplicationMenu(null)`. All windows closed quits the app. There is no tray in this contract.

## 3. Contracts

`src/renderer/env.d.ts` types `window.api` as `DesktopApi`. The Vite page can still open without preload, so `TitleBar` does not trust the type alone:

```ts
function readDesktopApi(): DesktopApi | null {
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('window' in candidate)) {
    return null
  }
  return candidate as DesktopApi
}
```

When the guard returns `null`, the button calls `message.info('窗口控制将在 Electron 应用中生效')`. A rejected invoke calls `message.error('窗口操作没有完成')`.

Title-bar double click calls `toggleMaximize`. Buttons on the bar stop double-click propagation so they do not also toggle the window.

Drag regions in `styles/index.css`:

```css
.ledger-titlebar { -webkit-app-region: drag; }
.ledger-no-drag { -webkit-app-region: no-drag; }
```

The header has `ledger-titlebar`. The theme, settings, and window buttons sit in `ledger-no-drag`.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Invoke with no arguments from the sender window | The window method runs. |
| Invoke with any payload | Main throws `窗口操作不接受参数`. The renderer shows `窗口操作没有完成`. |
| `window.api` missing or without `window` | No IPC call. Info message names Electron. |
| Sender window already destroyed | Handler returns. No message, because no rejection. |
| Renderer imports `electron` or `ipcRenderer` | Forbidden. The sandbox does not provide them. |

## 5. Good / Base / Bad Cases

- **Good.** A title-bar button calls `readDesktopApi()` and then one of the three no-argument methods.
- **Base.** The frozen title bar: theme cycle, settings, minimize, maximize, close. Theme and settings never call IPC.
- **Bad.** A new `window.api.files.read` or `window.api.db.query` added so the screen can reach a log or the database. `report.query` is the ledger read. It is not a general query channel.

## 6. Tests Required

No IPC test script exists. A bridge change still has to pass `pnpm run typecheck`. In Electron, the three buttons affect the current window. In the browser, they show the info message and do not throw.

## 7. Wrong vs Correct

#### Wrong

```ts
import { ipcRenderer } from 'electron'

await ipcRenderer.invoke('window:close', { force: true })
```

#### Correct

```ts
const api = readDesktopApi()
if (api === null) {
  message.info('窗口控制将在 Electron 应用中生效')
  return
}
await api.window.close()
```

## Don't

- Do not set `titleBarStyle: 'hiddenInset'` or draw macOS traffic lights. This window is a Windows frameless title bar.
- Do not register menu accelerators or a global shortcut. The application menu is `null`.
- Do not preload a hidden always-on-top window.
- Do not pass project ids, file paths, or SQL through the window channels.
