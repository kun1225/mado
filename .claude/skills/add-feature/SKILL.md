---
name: add-feature
description: Scaffold a new feature or domain in Mado's web app (apps/web/src/features/<domain>/) the way AGENTS.md "Adding a Feature" says - the spec in the Spec format, type, actions with a test, hooks, components, the spec table row and the domain map - then run the checks. Use when asked to add, start, create or scaffold a feature, domain or feature folder in apps/web, not to change an existing one.
---

# Add a feature

Follows "Adding a Feature" in `AGENTS.md`. `pnpm lint` checks the file names and the domain map, so get them right first time.

## 1. Read first

- `AGENTS.md` (Where Code Goes, File Names, Spec format) and `apps/web/ARCHITECTURE.md`.
- The spec of every domain the feature will import.
- Pick `<domain>` (kebab-case noun, like `tags`) and `<topic>` (usually the singular, like `tag`). Use a small domain as the model: `features/feedback/` or `features/search/`.

## 2. Create the files

In `apps/web/src/features/<domain>/`:

| File                      | Holds                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `<domain>.spec.md`        | The "Spec format" from `AGENTS.md`: purpose, Depends on / Used by, Behavior, Decisions (new ones `by AI`), Known gaps, Planned |
| `<topic>.type.ts`         | Zod schemas and the types inferred from them. Prefix types with the feature, in PascalCase: `TagRecord`                        |
| `<topic>.actions.ts`      | Plain async functions: validate with zod, read and write through `getLibraryStore()`. No React, no hooks                       |
| `<topic>.actions.test.ts` | Vitest next to the actions. Use `fake-indexeddb` like `features/sources/source.actions.test.ts`. Write it first                |
| `<topic>.hooks.ts`        | React Query: query keys, mutations, cache refresh after writes, toasts                                                         |
| `components/<name>.tsx`   | The UI of this domain, kebab-case names                                                                                        |

Code style: primary export first, `// *** Name ***` before each helper in call order, only "why" comments, no mutation. Import across folders with `#/`, and import types on their own `import type` line.

## 3. Wire it up

- Add a row for the spec to the spec table in `AGENTS.md`.
- For every domain the feature imports, add an arrow `<domain> -->|why| <other>` to the mermaid graph under "Domain map" in `apps/web/ARCHITECTURE.md`, and a row in the table under it. Lint reads these arrows; an import with no arrow fails.
- Add or change a route in `apps/web/src/routes/`. A route only loads data and composes.
- If it needs the server: `apps/api/src/<feature>/` with `<topic>.route.ts`, `<topic>.store.ts`, `<topic>.model.ts`; mount the route in `app.ts`; export the model from `database/schema.ts`; then `pnpm --filter api db:generate --name <what-changed>` and follow "Database" in AGENTS.md. Do not run migrations.

## 4. Run the checks

```sh
pnpm check-types
pnpm lint
pnpm --filter web test
pnpm --filter api test   # only if the API changed
```

Fix every error. A `conventions/import-boundaries` error means a missing arrow (add it if the dependency is intended) or a wrong import (fix it). Commit the spec, the docs and the code together.
