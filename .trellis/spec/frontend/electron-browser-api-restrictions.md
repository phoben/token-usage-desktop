# Browser APIs in the Renderer

The frozen screen runs both in the sandboxed Electron window and, during development, at the Vite URL in a normal browser. Code has to tolerate the browser case.

## Dialogs

Do not call `window.alert`, `window.confirm`, or `window.prompt`.

| Need | Frozen call |
| --- | --- |
| Explain export | `modal.info` |
| Confirm assignment | `modal.confirm` |
| Copy succeeded | `message.success` |
| Copy failed | `message.warning` |
| Startup switch | `message.info` |
| Window control outside Electron | `message.info` |
| Window control rejected | `message.error` |

All of those come from `App.useApp()`.

## Clipboard

`TokenAmount` copies the full integer. It tries `navigator.clipboard.writeText`. On failure it falls back to a temporary `textarea` and `document.execCommand('copy')`. Failure shows `复制未成功，请用悬停提示查看完整数值`. The button label remains available either way.

Do not copy session text. The amount is the only clipboard payload.

## Window controls

`window.api` is absent in the browser. `TitleBar` treats that as a normal development state and shows a message. It does not probe other Electron objects.

## Not part of this screen

The template restrictions for geolocation, Bluetooth, native notifications, print dialogs, and file-drop ingestion are not implemented here. Do not add `window.api.notification` or a File System Access call from a ledger component.

File logs, SQLite, and the save dialog for Excel belong in the main process behind a future contract. The renderer does not open them with browser file APIs.
