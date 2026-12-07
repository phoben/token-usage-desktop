<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Token Usage Desktop: local token ledger for AI coding tools on Windows">
</p>

<p align="center">
  <a href="README.md">中文</a>
</p>

<p align="center">
  <a href="https://github.com/phoben/token-usage-desktop/releases"><img src="https://img.shields.io/github/v/release/phoben/token-usage-desktop?label=release&color=2946DB" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2011-07080a" alt="Windows 11">
  <img src="https://img.shields.io/badge/login-none-07080a" alt="No login required">
  <img src="https://img.shields.io/badge/network-offline%20first-07080a" alt="Offline first">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-07080a" alt="MIT License"></a>
</p>

<p align="center"><strong>Roll up Codex, Claude Code, and Grok Build usage into one local ledger on Windows.</strong><br>Attribute tokens by repository, trace what burned today, and export Excel that matches the on-screen report.</p>

---

## Screenshots

<p align="center">
  <img src="./assets/readme/showcase-main.png" width="100%" alt="Usage overview: grouped project sidebar, token metrics, usage trend, today's pulse, and an unassigned-usage reminder (demo data)">
</p>

<p align="center">
  <sub>Demo data for layout only. Your local usage is never uploaded.</sub>
</p>

<table>
  <tr>
    <td width="50%">
      <img src="./assets/readme/showcase-narrow.png" width="100%" alt="Narrow window: sidebar collapses to an icon rail and metrics stack into fewer columns">
      <sub>Narrow layout: sidebar collapses to initials</sub>
    </td>
    <td width="50%">
      <img src="./assets/readme/showcase-attribution.png" width="100%" alt="Manage unassigned usage: list unattributed workspaces and assign them to a project without changing totals">
      <sub>Unassigned: fix missing project identity without changing totals</sub>
    </td>
  </tr>
</table>

---

<p align="center">
  <img src="./assets/readme/section-features.svg" width="100%" alt="Why this app">
</p>

| Capability | What you get |
| --- | --- |
| **Local attribution** | Main clones, worktrees, and separate checkouts merge into one project (`owner/repo`). |
| **One metric contract** | Input, output, cache hit, and total stay consistent across filters, drill-down, and Excel; missing values stay missing. |
| **Fix unassigned rows** | Usage without repo evidence is tracked separately and can be assigned manually without changing overall totals. |
| **Offline first** | No login, no usage upload; signed installs can check public updates while offline query and export still work. |
| **Privacy boundaries** | Stores stats and a one-line session title only; no full prompts, replies, or credentials in the DB or exports. |

Production ingestion: **Codex**, **Claude Code**, **Grok Build** (see `src/main/services/ingestion/production-allowlist.ts`).

---

<p align="center">
  <img src="./assets/readme/section-how.svg" width="100%" alt="How it works">
</p>

<p align="center">
  <img src="./assets/readme/workflow.svg" width="100%" alt="Read-only tool logs through adapters into SQLite, then report and Excel">
</p>

The app read-only ingests local stats written by each tool, normalizes and deduplicates into SQLite, and serves a single-page ledger. Export snapshots match the same filters shown on screen.

Typical flow:

1. Open the app — default view is **Today · All projects**.
2. Pick a project on the left or change date, tool, and model filters on the right.
3. Expand rows to inspect tool subtotals and workspace sources.
4. Use the sidebar reminder to assign unassigned usage.
5. **Export current range** to `.xlsx` (summary + detail sheets).

---

<p align="center">
  <img src="./assets/readme/section-start.svg" width="100%" alt="Get started">
</p>

### End users

1. Download the latest Windows installer from [GitHub Releases](https://github.com/phoben/token-usage-desktop/releases).
2. Install supported AI coding tools and generate some local usage logs.
3. On first launch, history may backfill in the background; today appears first.
4. Signed installs can **Check for updates** in Settings; dev and unsigned builds skip update checks.

### Developers

**Requirements:** Windows 11, Node.js 22+, pnpm 10+

```powershell
git clone https://github.com/phoben/token-usage-desktop.git
cd token-usage-desktop
pnpm install
pnpm dev
```

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Dev run (`userData` uses `-dev` suffix, isolated from install) |
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (`src/**/*.test.ts`) |
| `pnpm test:db` | SQLite migration smoke (Electron) |
| `pnpm build` | Build main, preload, renderer |
| `pnpm pack:win` | Unsigned Windows NSIS package in `release/` |

> Not an npm library. `node_modules/`, build output, and local DBs are not committed.  
> New tool adapters must pass [production onboarding](.trellis/spec/backend/tool-source-adapter.md).

---

## Docs

| Doc | Purpose |
| --- | --- |
| [PRD](docs/PRD.md) | Behavior and acceptance |
| [Glossary](CONTEXT.md) | Project, workspace, stat day, etc. |
| [Roadmap](docs/蓝图.md) | Task progress (Chinese) |
| [Privacy](docs/PRIVACY.md) | What is read, stored, exported |
| [Contributing](CONTRIBUTING.md) | How to contribute |
| [Adapters](docs/ADAPTER.md) | Adding tools |

**Out of scope for v1:** cross-device sync, cloud usage API, WSL/multi-user ingestion, cost estimation, full conversation search. Cursor and other non-allowlisted tools are not supported sources yet.

---

## License

[MIT](LICENSE)