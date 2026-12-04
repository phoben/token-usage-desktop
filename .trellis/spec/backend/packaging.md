# Windows packaging

Executable contract for an unsigned NSIS package. Do not treat `logging.md` electron-log examples as this app's pack path.

## 1. Scope / Trigger

Use this when building `Token Usage Setup 0.0.0.exe`, checking that the package matches a commit, or deciding whether a package may be launched.

## 2. Signatures

Config file: `electron-builder.yml`.

```yaml
appId: local.token-usage.desktop
productName: Token Usage
directories.output: release
npmRebuild: false
win.target: nsis
```

`package.json` `version` is `0.0.0`. Local shortcut:

```text
pnpm pack:win
```

That runs `pnpm build` then `electron-builder --win nsis --publish never`. For a **reproducible candidate**, still prefer a clean detached worktree of one commit:

```text
pnpm install --frozen-lockfile
pnpm build
pnpm exec electron-builder --win nsis --publish never
```

Set `CSC_IDENTITY_AUTO_DISCOVERY=false` for that process. Do not set `CSC_LINK`, `WIN_CSC_LINK`, `CSC_KEY_PASSWORD`, or `CSC_NAME`.

## 3. Contracts

The builder must see a clean `HEAD` with a full commit SHA. `release/` from a dirty tree is not a candidate.

Dev and packaged data are different paths. `src/main/env-setup.ts` appends `-dev` to `userData` only when `!app.isPackaged`. A packaged process uses the real user-data directory, so it must not be started on the owner's machine.

The checked package is current-user NSIS (`oneClick` true, `perMachine` false). Signing is skipped. `npmRebuild: false` means `better-sqlite3` is not recompiled during the pack. Native-module proof is a separate isolated run, not a double-click.

Record path, byte size, SHA-256, and the source SHA after the build. A later docs commit that records the hash is not the source SHA inside the package.

The package previously accepted by QA stays recorded as SHA-256 `0906210841cfb269b8f9bdb0829c976ea817f699d581fdeb11065dc83d2a9a93`, source `51359fa2`, with 3 migrations. A newer package does not inherit that acceptance. Do not overwrite that installer directory.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Worktree dirty, or `HEAD` is not the intended commit | Do not run electron-builder |
| A signing env var is set | Clear it for the build process; do not sign |
| Builder exits 0 | Record the exe hash; do not execute the exe or the installer |
| `app.isPackaged === true` | No `-dev` suffix; opening it can read the owner's ledger |
| Need SQLite, tray, offline, or login proof | Use an isolated user-data directory and do not change the host login item or sleep state |

## 5. Good / Base / Bad Cases

- Good: `git worktree add --detach <new-empty-dir> <sha>`, build there, hash `release/Token Usage Setup 0.0.0.exe`, leave the previous isolate untouched.
- Base: one successful unsigned build. Reproducible build stays unverified until a second clean build matches the hash.
- Bad: `pnpm exec electron-builder` in `E:\Develop\token-usage-desktop` while it has uncommitted files, or launching the new exe to "see if it opens".

## 6. Tests Required

- `git status --short` in the worktree is empty and `git rev-parse HEAD` is the recorded SHA before the build.
- After the build, `Get-FileHash -Algorithm SHA256` on the exe is the value written into `docs/蓝图.md` and `.trellis/tasks/12-04-c1-windows-package/`.
- `pnpm test:db` covers migration count for the source that was packed. It does not prove the exe loads SQLite.

## 7. Wrong vs Correct

#### Wrong

```text
# dirty main checkout
pnpm exec electron-builder --win nsis
& ".\release\Token Usage Setup 0.0.0.exe"
```

#### Correct

```text
git worktree add --detach C:\Users\<you>\AppData\Local\token-usage-c1-<sha> <full-sha>
# in that directory, with signing discovery off
pnpm install --frozen-lockfile
pnpm build
pnpm exec electron-builder --win nsis --publish never
```

Do not run the NSIS installer on the owner's machine. A packaged `Token Usage.exe` may be started only when `TOKEN_USAGE_USER_DATA` points at an empty directory that is not the owner's ledger. Without that variable it uses the real user-data directory and must not be launched.

## 8. Online update artifact (D7)

`pnpm pack:win` and the C1 unsigned acceptance path stay `--publish never`. Production update installers are built only by `.github/workflows/release.yml` after a `vX.Y.Z` tag, with `TOKEN_USAGE_UPDATER_PUBLIC_KEY` injected at build time and a Minisign `.exe.sig` beside the NSIS output. Those artifacts publish to `https://lsupdates.yugasoft.cn/token-usage/` using the same Tencent COS bucket and CAM identity as LingoStack, with object prefix `token-usage` only. Do not upload to `lingostack/` or change LingoStack CDN rewrite rules. C1 rules still forbid starting an unreviewed local `release/*.exe` on the owner's machine. Human setup, first release, and isolated acceptance steps: `docs/在线更新-人工发布与验收.md` (Chinese).
