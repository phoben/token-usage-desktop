# Backend Development Guidelines Index

This repository's main process uses Electron, `better-sqlite3`, and SQL files in `src/main/db/migrations/`. It does not use Drizzle, Zod, `electron-store`, or `electron-log`. Files below that still describe those libraries are leftover templates. Do not add those dependencies from them.

Read [sqlite-ledger.md](./sqlite-ledger.md) before a schema or ingestion change, and [tool-source-adapter.md](./tool-source-adapter.md) before adding or materially changing a tool source adapter. Read [packaging.md](./packaging.md) before an installer build. `src/main/env-setup.ts` is the userData rule: append `-dev` only when `!app.isPackaged`.

> **Tech Stack**: Electron main process + better-sqlite3. Template notes below are not the selected stack.

## Related Guidelines

| Guideline                 | Location     | When to Read                 |
| ------------------------- | ------------ | ---------------------------- |
| **Shared Code Standards** | `../shared/` | Always - applies to all code |

---

## Documentation Files

| File                                               | Description                                       | When to Read                       |
| -------------------------------------------------- | ------------------------------------------------- | ---------------------------------- |
| [directory-structure.md](./directory-structure.md) | Project structure and domain organization         | Starting a new feature             |
| [api-module.md](./api-module.md)                   | API module pattern (types, procedures, lib)       | Creating/modifying service modules |
| [api-patterns.md](./api-patterns.md)               | Common patterns for API calls and data operations | Implementing CRUD, pagination      |
| [error-handling.md](./error-handling.md)           | Error handling strategies in procedures           | Handling errors in transactions    |
| [sqlite-ledger.md](./sqlite-ledger.md)             | SQL migrations, sessions, durations, exclusion    | Database or ingestion change       |
| [tool-source-adapter.md](./tool-source-adapter.md) | Tool discovery, parse, checkpoints, attribution   | New/changed Codex-like tool adapter |
| [packaging.md](./packaging.md)                     | Unsigned NSIS from a clean commit                 | Installer build                    |
| [tray.md](./tray.md)                               | Tray click, hover text, and context menu          | Tray or scan-interval change       |
| [database.md](./database.md)                       | Template only. Do not follow for this app.        | Never for this repository          |
| [environment.md](./environment.md)                 | Dev/prod isolation, userData separation           | Setting up environment, debugging  |
| [type-safety.md](./type-safety.md)                 | Zod schemas, discriminated unions, type patterns  | Type-related decisions             |
| [logging.md](./logging.md)                         | Logging and native module packaging               | Debugging, packaging               |
| [pagination.md](./pagination.md)                   | Cursor vs offset pagination guidelines            | Implementing list APIs             |
| [quality.md](./quality.md)                         | Import paths, Vite config, code quality           | Before committing                  |
| [macos-permissions.md](./macos-permissions.md)     | macOS system permissions (mic, accessibility)     | Features requiring permissions     |
| [text-input.md](./text-input.md)                   | Text insertion without clipboard pollution        | Voice-to-text, paste features      |

---

## Quick Navigation

### Service Module Structure

| Task                          | File                                               |
| ----------------------------- | -------------------------------------------------- |
| Project structure             | [directory-structure.md](./directory-structure.md) |
| Domain module pattern         | [api-module.md](./api-module.md)                   |
| Write types.ts                | [api-module.md](./api-module.md)                   |
| Write procedure               | [api-module.md](./api-module.md)                   |
| Write lib/ helpers            | [api-module.md](./api-module.md)                   |
| Common patterns               | [api-patterns.md](./api-patterns.md)               |
| Anti-patterns                 | [api-patterns.md](./api-patterns.md)               |
| Pagination (cursor vs offset) | [pagination.md](./pagination.md)                   |

### Type Safety

| Task                 | File                               |
| -------------------- | ---------------------------------- |
| Type safety patterns | [type-safety.md](./type-safety.md) |
| Discriminated unions | [type-safety.md](./type-safety.md) |
| Zod-first types      | [type-safety.md](./type-safety.md) |
| Zod error handling   | [type-safety.md](./type-safety.md) |

### Database (Drizzle + SQLite)

| Task                 | File                         |
| -------------------- | ---------------------------- |
| Setup Drizzle client | [database.md](./database.md) |
| Define schema        | [database.md](./database.md) |
| Timestamp precision  | [database.md](./database.md) |
| Batch queries        | [database.md](./database.md) |
| Database migrations  | [database.md](./database.md) |

### Error Handling

| Task                    | File                                     |
| ----------------------- | ---------------------------------------- |
| Error categories        | [error-handling.md](./error-handling.md) |
| Transaction errors      | [error-handling.md](./error-handling.md) |
| Input validation errors | [error-handling.md](./error-handling.md) |

### Configuration & Logging

| Task                     | File                               |
| ------------------------ | ---------------------------------- |
| Environment isolation    | [environment.md](./environment.md) |
| Logging                  | [logging.md](./logging.md)         |
| Scoped logger            | [logging.md](./logging.md)         |
| Packaging native modules | [logging.md](./logging.md)         |

### Import Paths & Quality

| Task                       | File                       |
| -------------------------- | -------------------------- |
| Main process imports       | [quality.md](./quality.md) |
| Renderer imports (@shared) | [quality.md](./quality.md) |
| Code quality               | [quality.md](./quality.md) |

---

## Core Rules Summary

| Rule                                                           | Reference                                      |
| -------------------------------------------------------------- | ---------------------------------------------- |
| **Append `-dev` to userData only when unpackaged**            | [packaging.md](./packaging.md)                 |
| **Import `./env-setup` before other app paths**                | `src/main/env-setup.ts`                        |
| **Main process: use relative paths** for `src/shared/` imports | [quality.md](./quality.md)                     |
| **Renderer: use `@shared` alias** for shared types             | [quality.md](./quality.md)                     |
| **Service modules follow domain layout**                       | [api-module.md](./api-module.md)               |
| **IPC handlers are thin wrappers** calling procedures          | [api-module.md](./api-module.md)               |
| **Transaction helpers must throw**, not silent return          | [error-handling.md](./error-handling.md)       |
| **Data integrity errors must throw** in transactions           | [error-handling.md](./error-handling.md)       |
| **Validate IPC at runtime. Do not add Zod.**                   | [sqlite-ledger.md](./sqlite-ledger.md)         |
| **No non-null assertions `!`**                                 | [type-safety.md](./type-safety.md)             |
| **Use cursor pagination** for user-facing lists                | [pagination.md](./pagination.md)               |
| **Add the next SQL file. Do not edit a published migration.**  | [sqlite-ledger.md](./sqlite-ledger.md)         |
| **Tray reads today through the ledger worker**             | [tray.md](./tray.md)                               |
| **Use `logger.scope()`** for module loggers                    | [logging.md](./logging.md)                     |
| **Check permissions before use** on macOS                      | [macos-permissions.md](./macos-permissions.md) |
| **Use direct text insertion** instead of clipboard             | [text-input.md](./text-input.md)               |

---

## Reference Files

| Feature            | Typical Location                   |
| ------------------ | ---------------------------------- |
| SQL migrations     | `src/main/db/migrations/`          |
| Migration runner   | `src/main/db/migrate.ts`           |
| Ledger file        | `userData/ledger.sqlite`           |
| Service module     | `src/main/services/{domain}/`      |

---

**Language**: All documentation must be written in **English**.
