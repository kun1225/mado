# Mado

Mado is a design inspiration library. Read this file first, then `apps/web/ARCHITECTURE.md`, then the spec of the feature you change.

## Repo Map

```text
apps/web            The product: TanStack Start + React. Runs in the browser and inside the desktop app.
apps/api            Hono API on Cloudflare Workers: auth, site previews, feedback, sync.
apps/desktop        Electron app for macOS. Loads the web app and keeps the library in a folder.
apps/motion         Remotion. Renders the link preview image (apps/web/public/og.png).
packages/ui         Shared UI primitives: buttons, dialogs, menus. No app or domain logic.
packages/*-config   Shared ESLint and TypeScript config.
docs/               roadmap.md, prd.md, brand/. docs/plans/ holds plans that are not shipped; docs/plans/done/ keeps shipped ones as history.
```

## Where Code Goes

### Web (`apps/web/src`)

```text
routes/                       Route files only: load data and compose features
  <page>/-components/         Page layout that mixes several domains, used by this route only
features/<domain>/            Everything one domain owns
  <topic>.actions.ts          Domain logic: validate with zod, read and write records. No React.
  <topic>.hooks.ts            React Query hooks: query keys, mutations, cache refresh, toasts
  <topic>.type.ts             Types, and the zod schemas they come from
  <topic>.ts                  Pure logic and helpers
  <domain>.spec.md            Behavior and decisions
  components/                 React UI of this domain
components/                   UI no single domain owns: building blocks (masonry, reveal) and the action dock, which ties domains together
hooks/                        React hooks with no domain, named use-<name>.ts
```

A domain may import another domain. Keep the arrows in the domain map in `apps/web/ARCHITECTURE.md` true.

Browser tests live outside `src`, in `apps/web/e2e/`: one `<flow>.e2e.ts` per user flow, run by Playwright. See `apps/web/e2e/README.md`.

### API (`apps/api/src`)

```text
app.ts                Mounts every router, CORS and body limits
app-deps.ts           Builds the database-backed parts, once, for server.ts and worker.ts
server.ts             Node entry for local dev
worker.ts             Cloudflare Worker entry and the hourly cron
json-body.ts          Request helpers every route shares
database/             The connection, and schema.ts, which re-exports every model for drizzle-kit
<feature>/
  <topic>.route.ts    HTTP only: read the request, check it with zod, call a store or logic, reply
  <topic>.store.ts    Database reads and writes
  <topic>.model.ts    Drizzle tables
  <topic>.type.ts     Types
  <topic>.ts          Pure logic and outside services
```

### Desktop (`apps/desktop/src/main`)

Plain JavaScript run by Electron. `main.js` opens the window, `ipc.js` answers the web app through `preload.cjs`, and `library-*.js` reads and writes the library folder. See `apps/desktop/desktop.spec.md`.

### Which folder?

| You are adding                                | Put it in                                                                     |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| A page                                        | `apps/web/src/routes/`                                                        |
| UI for one domain                             | `apps/web/src/features/<domain>/components/`                                  |
| Page layout that mixes domains, for one route | `apps/web/src/routes/<page>/-components/`                                     |
| UI no single domain owns                      | `apps/web/src/components/`                                                    |
| A primitive such as a button or a dialog      | `packages/ui/src/`                                                            |
| Code that reads or writes library records     | `apps/web/src/features/<domain>/<topic>.actions.ts`                           |
| A query or a mutation for React               | `apps/web/src/features/<domain>/<topic>.hooks.ts`                             |
| A React hook with no domain                   | `apps/web/src/hooks/use-<name>.ts`                                            |
| An API endpoint                               | `apps/api/src/<feature>/<topic>.route.ts`, mounted in `app.ts`                |
| A database table                              | `apps/api/src/<feature>/<topic>.model.ts`, exported from `database/schema.ts` |

### Page or domain?

Ask this for every new component:

| The component                                       | Put it in                                    |
| --------------------------------------------------- | -------------------------------------------- |
| Lays out one page, from several domains             | `routes/<page>/-components/`                 |
| Shows or changes one domain's data                  | `features/<domain>/components/`, on any page |
| Ties two or more domains together, or has no domain | `components/`                                |
| Is a primitive with no app logic                    | `packages/ui/src/`                           |

A component moves up only when a second user needs it. A page-only component stays next to its route until a second page needs it. Domain UI stays in its domain even when only one page shows it, so a change to a domain stays in one folder.

## File Names

- Use kebab-case.
- A dot names the file's role, and a dash is part of the name: `<topic>.<role>.ts`. The roles are `actions`, `hooks`, `route`, `store`, `model`, `type`, `test`, `e2e` and `spec`.
- A file with no role holds pure logic or helpers: `site-safe-fetch.ts`.
- `<topic>` is what the file is about, usually the domain's noun. When a domain has two files with one role, the topic tells them apart: `sync.store.ts` and `sync-file.store.ts`.
- A test sits next to its file and adds `.test`: `source.actions.test.ts`.
- React components use `.tsx` and no role.
- `pnpm lint` checks these names (see Checks).

## Component Names

We take the idea of BEM (block, element, modifier) for component names, not for CSS classes. Mado styles with Tailwind, so it has no class names to name.

- The file name is the component name in kebab-case: `source-card.tsx` exports `SourceCard`. A file may also export parts that callers put together with it, as `packages/ui/src/dialog.tsx` does.
- A name makes sense outside its folder and is unique in the app: `TagCanvasLabel` and `LandingLogo`, not `Label` and `Logo`. Only `packages/ui` uses plain names: `Button`, `Dialog`.
- **Block:** the whole thing, named for its domain or page: `SourceDetailDialog`.
- **Element:** a part takes the name of its whole: `SettingsDataTabStorage` in `settings-data-tab-storage.tsx`. Sorted by name, the files of one block sit together. Keep a short part in its block's file, below the block. Give it its own file when it grows or another component needs it.
- **Modifier:** a variation is a prop, not a new name: `<LandingDemo demo="sort">`, not `LandingSortDemo`.
- Never end a name with a word that says nothing: `Wrapper`, `Container`, `Content`, `Component`, `Section`, `Item`.
- A part that stays private in its block's file may keep a short name, like `DemoPanel` in `landing-demo.tsx`.
- `packages/ui` keeps the names of shadcn/ui and Base UI, such as `DialogContent` and `MorphContextMenuItem`.
- Route files export TanStack's `Route`, so only their `-components/` are checked.
- `pnpm lint` checks the file name and the endings of every exported component in `apps/web/src` (see Checks).

When one of these endings fits, use it. Each one means one thing:

| Ending   | Means                                                      | Example                    |
| -------- | ---------------------------------------------------------- | -------------------------- |
| `View`   | All the UI of one page, when the page needs its own layout | `LibraryView`              |
| `Dialog` | A box on top of the page that asks or shows something      | `CollectionDeleteDialog`   |
| `Tab`    | One tab of a dialog                                        | `SettingsDataTab`          |
| `Panel`  | An area at the side of a page or a dialog                  | `SourceDetailPanel`        |
| `Card`   | One thing in a box                                         | `SourceCard`               |
| `Grid`   | Many cards in a grid                                       | `SourceGrid`               |
| `Row`    | One line in a list                                         | `SettingsSwitchRow`        |
| `Menu`   | A dropdown of actions on one thing                         | `CollectionMenu`           |
| `Form`   | Fields and a submit                                        | `SettingsAuthForm`         |
| `Notice` | A message shown in place of what cannot load               | `StorageUnsupportedNotice` |

## Reuse UI

One look has one component. A new look of a basic part is a new variant of that part, not a new component.

- The basic parts live in `packages/ui/src/`: shadcn/ui on Base UI, with variants from `cva`. Need a button, field or link that looks a little different? Add a variant to its file, such as `variant: { muted }` in `button.tsx`. Then use it: `<Button variant="muted">`. Never copy its classes into a page.
- To give the look of a part to another element, use `render`: `<TextLink render={<button type="button" />}>` for a text action, `<TextLink render={<Link to="/terms" />}>` for a router link. The parts are built on Base UI, not Radix.
- `className` on a part only places it: margin, width, `flex-1`, `self-start`. Its color, size and shape come from a variant.
- Before you add a variant, look for one that fits. Before you add a part, look in `packages/ui/src/` and `apps/web/src/components/`.
- When the same piece of UI shows up in two places, make it one component, in the folder "Page or domain?" names.
- `pnpm lint` fails an `<a>`, `<button>`, `<input>`, `<select>` or `<textarea>` with a `className` in `apps/web/src`. A control that no part looks like, such as the card's open area or a color swatch, goes in the ignore list in `apps/web/eslint.config.js` with a `// Why:` line. When only one line of a file is like that, disable the rule on that line with `-- Why:`.

## Adding a Feature

1. Read `apps/web/ARCHITECTURE.md` and the specs of the domains you touch.
2. Create `apps/web/src/features/<domain>/` with `<domain>.spec.md` in the format below, and add a row to the spec table.
3. Add `<topic>.type.ts`, `<topic>.actions.ts` with its test, `<topic>.hooks.ts`, and the UI in `components/`.
4. Add or change a route in `routes/`. A route only composes.
5. If the feature needs the server, add `apps/api/src/<feature>/` with a route, a store and a model, mount it in `app.ts`, export the model from `database/schema.ts`, then run `pnpm --filter api db:generate --name <what-changed>`. See "Database".
6. Update the domain map in `apps/web/ARCHITECTURE.md` when the feature depends on another domain.
7. Run the checks below.

The `/add-feature` skill (`.claude/skills/add-feature/`) walks an agent through these steps.

## Checks

```sh
pnpm check-types
pnpm lint
pnpm --filter web test
pnpm --filter api test
pnpm --filter @repo/eslint-config test
pnpm --filter web e2e
```

`e2e` runs the main user flows in headless Chromium against its own Vite on port 3299. The first time, install the browser with `pnpm --filter web exec playwright install chromium`.

`pnpm lint` checks these conventions, so a break fails the lint, not the review. The rules live in `packages/eslint-config/conventions.js`.

| Rule                                                                                        | Where                                  | ESLint rule                     |
| ------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------- |
| File names: kebab-case, and only the roles in "File Names" after a dot                      | `apps/web/src`, `apps/api/src`         | `conventions/file-name`         |
| A domain imports only the domains it has an arrow to in the domain map of `ARCHITECTURE.md` | `apps/web/src/features`, except tests  | `conventions/import-boundaries` |
| `features/`, `components/` and `hooks/` never import `routes/`; `hooks/` imports no feature | `apps/web/src`                         | `conventions/import-boundaries` |
| A `.tsx` file exports the component its name spells, and no export ends in a vague word     | `apps/web/src`, except route files     | `conventions/component-name`    |
| `*.actions.ts` never imports React, React Query or a `.hooks` file                          | `apps/web/src`                         | `no-restricted-imports`         |
| An `<a>`, `<button>`, `<input>`, `<select>` or `<textarea>` has no `className` (Reuse UI)   | `apps/web/src`, except the ignore list | `no-restricted-syntax`          |
| `packages/ui` never imports app code                                                        | `packages/ui/src`                      | `no-restricted-imports`         |

Generated files (`routeTree.gen.ts`) are exempt, and route files may use TanStack Router names (`__root.tsx`, `$collectionId.tsx`). In `apps/api` and `packages/ui`, ESLint parses TypeScript with `typescript-eslint` and runs the base rules, import sorting and, in `packages/ui`, the React hooks rules on it, next to these rules.

CI (`.github/workflows/ci.yml`) runs these checks on every push and pull request. Tests need no secrets and no local `.env`.

In `apps/web`, `*.test.ts` runs in Node and `*.test.tsx` runs in jsdom with Testing Library; `vitest.setup.dom.ts` patches the places where jsdom differs from a browser. A component test checks the Behavior bullets of a spec from the user's side and names the spec in its `describe`. Mock only the edges: `fetch`, the better-auth client, OPFS media files and browser pickers. Records go through the real IndexedDB store (`fake-indexeddb`); call `setStorageAccount` with a new id in each test to start from an empty library.

## Code Organization

- Keep the primary exported function near the top of its implementation file so the developer can see the prmiary function when they get into the file.
- Keep the main flow short and easy to scan. Move distinct steps, such as visibility checks, bounds calculations, validation, and cleanup, into small, clearly named helper functions instead of long inline blocks, including inside effects and callbacks.
- Each helper should do one clear job. Extract helpers when their names make the caller easier to understand, even when used only once; keep simple expressions inline when a helper would add no clarity.
- Order functions by their call hierarchy. Place the primary function first, then place each helper after its caller in call order.
- Add a `// *** FunctionName ***` comment before each secondary function to make the call hierarchy visible.
- Keep helper functions private by default. Export a helper only when direct testing provides real value, and place test-facing exports in a final export block.
- Keep feature-specific implementation details in the feature module when they have no independent reuse.
- Extract feature types into a dedicated `<feature>.type.ts` file.
- Prefix feature types with the feature name and use PascalCase, such as `SitePreviewHtmlMetadata`.

## Comments

- Write only "why" comments: a reason, a limit, a trap. Start them with `Why:` when the reason is not obvious from the line.
- Do not write comments that say what the code does or how. Rename the code instead.
- A doc comment (`/** */`) on an exported function says what it promises, in one line.

## Fix the Cause

- When something breaks, find why it breaks and fix that. Do not patch around it.
- No `setTimeout` to "wait a bit", no retry loop that hides a race, no `try/catch` that swallows an error, no `as any` or `!` to quiet the types, no special case for one bad input.
- If the real fix is too big for the task, stop and say so. Write the cause in the spec's "Known gaps".

## Database

The API uses Postgres on Neon, with Drizzle. Each table lives in the feature that owns it.

```text
apps/api/
  src/<feature>/<topic>.model.ts   The tables of one feature. The truth about every column
  src/<feature>/<topic>.store.ts   Reads and writes. Gets the database as an argument from app-deps.ts
  src/database/database.ts         The one connection, made in app-deps.ts
  src/database/schema.ts           Re-exports every *.model.ts, for drizzle-kit
  drizzle/NNNN_<what-changed>.sql  The migrations, made by drizzle-kit
  drizzle/meta/                    drizzle-kit's journal and snapshots
```

### Schema

- A table name is singular snake_case: `library_record`. Its Drizzle export is the same name in camelCase: `libraryRecord`. Why: better-auth's adapter finds its tables by singular names, such as `user`.
- An id is a `uuid` with `defaultRandom()`. Leave out the default only when the device makes the id, as in `library_record`. Use a text id only in the better-auth tables.
- A foreign key column is `<table>_id`. Every `.references()` says its `onDelete`. Index a foreign key that a query filters by.
- Save a time, not a flag: `unused_at`, `deleted_at`, never `is_unused`. better-auth's `email_verified` is the one exception. Every new table has `created_at`. `library_record` and `stored_file` came before this rule.
- A set of values is a `text` column with `{ enum: VALUES }`, and `VALUES` is a const array in the feature's `.type.ts`, such as `AUTH_USER_PLANS`. Why: a Postgres enum needs a special migration for each new value.
- A rule that must never break, such as unique or a check, goes in the database, not only in zod.
- A column whose meaning is not clear from its name gets a comment.
- `auth.model.ts` follows better-auth's schema. Change its tables only when better-auth needs it. Only `user.plan` is ours.

### Migrations

1. Change the `*.model.ts`.
2. `pnpm --filter api db:generate --name <what-changed>`. Read the SQL it wrote.
3. Commit the model, the SQL and `drizzle/meta/` together. One topic per migration.

- Never edit or delete a migration that is on `main`. A database that ran it never runs it again. Fix it with a new migration.
- SQL you write by hand starts with `-- Written by hand:` and why. Give it a test on PGlite: apply the migrations before it, add rows, apply it, check the rows.
- **A migration never breaks the code that is live**, because it runs before the new code is deployed. Expand, then contract:
  - A new `NOT NULL` column: add it with a default, or add it as null, fill it, and make it `NOT NULL` in a later migration.
  - A rename: add the new column and copy the data. Deploy code that uses only the new one. Drop the old one in a later migration.
  - A drop: only after a deploy that no longer reads it.
- Migrations run only when the owner asks. In production: Neon snapshot, then `pnpm --filter api db:migrate`, then deploy.

### What checks it

- `pnpm --filter api test` fails when a `*.model.ts` is not in `schema.ts`, and when a model changed without a migration (`src/database/schema.test.ts`).
- CI fails when a migration that was already on the branch changed, or when `drizzle/meta/_journal.json` changed other than at its end.

## Feature Specs

- Each feature folder may have a `<feature>.spec.md`. It records user-facing behavior, decisions with their reasons, and known gaps.
- Read `apps/web/ARCHITECTURE.md` first to see how the domains relate, then read the spec of the feature you change.
- When you change behavior, a decision, or a dependency between domains, update the spec and `ARCHITECTURE.md` in the same commit. A wrong spec is worse than no spec.
- When you add a spec, add a row to the table below.
- Write new specs in the format under "Spec format". Move an old spec to it when you next change that feature. Leave `by` off old decisions, because nobody knows who made them.

| Doc                                                                                                              | Purpose                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [`apps/web/ARCHITECTURE.md`](apps/web/ARCHITECTURE.md)                                                           | Layers, domain dependencies, external API calls, and key flows across domains                                 |
| [`docs/roadmap.md`](docs/roadmap.md)                                                                             | Product direction and phases: free local launch, cloud, AI, client sharing, then teams                        |
| [`apps/web/src/features/sources/sources.spec.md`](apps/web/src/features/sources/sources.spec.md)                 | Saved images, videos and websites: adding, compression, the detail dialog, replacing files, the trash         |
| [`apps/web/src/features/collections/collections.spec.md`](apps/web/src/features/collections/collections.spec.md) | Collections and nested folders: naming, what a collection shows, counts, previews, deleting                   |
| [`apps/web/src/features/search/search.spec.md`](apps/web/src/features/search/search.spec.md)                     | Name search over collections and sources, and recent searches                                                 |
| [`apps/web/src/features/auth/auth.spec.md`](apps/web/src/features/auth/auth.spec.md)                             | Optional accounts, guest mode, sign-in flows, safe redirects, account switching                               |
| [`apps/web/src/features/settings/settings.spec.md`](apps/web/src/features/settings/settings.spec.md)             | The settings dialog: tabs, the account tab, sign in/out, and the URL params email links use                   |
| [`apps/web/src/features/storage/storage.spec.md`](apps/web/src/features/storage/storage.spec.md)                 | IndexedDB and OPFS per account, migrations, rules for schema changes                                          |
| [`apps/web/src/features/export/export.spec.md`](apps/web/src/features/export/export.spec.md)                     | Export all sources as a zip: folder layout, file names, `library.json` for import                             |
| [`apps/web/src/features/flags/flags.spec.md`](apps/web/src/features/flags/flags.spec.md)                         | Feature flags in the web app and API: how to add, read and remove one                                         |
| [`apps/web/src/features/import/import.spec.md`](apps/web/src/features/import/import.spec.md)                     | Import a folder or an unzipped export, or copy the guest library into an account: ids, skipped files          |
| [`apps/web/src/features/feedback/feedback.spec.md`](apps/web/src/features/feedback/feedback.spec.md)             | The Feedback tab in settings and `POST /api/v1/feedback`: fields, rate limit, why not Google Sheets           |
| [`apps/web/src/features/landing/landing.spec.md`](apps/web/src/features/landing/landing.spec.md)                 | The landing page at `/`: sections, the intro, word reveal, the real library in a "try it" frame               |
| [`apps/web/src/features/legal/legal.spec.md`](apps/web/src/features/legal/legal.spec.md)                         | The Privacy Policy at `/privacy` and Terms of Service at `/terms`: what they promise, and when to update them |
| [`apps/web/src/features/shortcuts/shortcuts.spec.md`](apps/web/src/features/shortcuts/shortcuts.spec.md)         | Keyboard shortcuts: search, select all, delete, the `?` list, and why Space does not open a card              |
| [`apps/web/src/features/pwa/pwa.spec.md`](apps/web/src/features/pwa/pwa.spec.md)                                 | Browser installation, app icons, and current offline limits                                                   |
| [`apps/desktop/desktop.spec.md`](apps/desktop/desktop.spec.md)                                                   | The macOS Electron app: the library folder, files Finder and AI agents can edit, and the bridge               |
| [`apps/web/src/features/projects/projects.spec.md`](apps/web/src/features/projects/projects.spec.md)             | (Planned) Brand projects: brief, picked sources, canvases                                                     |
| [`apps/web/src/features/canvas/canvas.spec.md`](apps/web/src/features/canvas/canvas.spec.md)                     | The tag canvas (the library's Canvas tab), React Flow, and the planned project canvas                         |
| [`apps/web/src/features/review/review.spec.md`](apps/web/src/features/review/review.spec.md)                     | The library's Review tab: one random source at a time, keep or delete, until all are done                     |
| [`apps/web/src/features/sync/sync.spec.md`](apps/web/src/features/sync/sync.spec.md)                             | One library on every device: records and files in R2 sync; sync status and the desktop folder are planned     |

### Spec format

Split a spec into what is true today and what is planned. Acceptance criteria, seams and open questions belong to planned work. When the work ships, fold them into **Behavior** and the tests, and delete them from **Planned**.

```markdown
# <Feature>

Who it is for and what problem it solves, in one or two sentences.

**Depends on:** <domains>. **Used by:** <domains>.

## Behavior

- One bullet per thing a user can see or do today. Each bullet can become a test.

## Decisions

- **D1** <The decision.> <Why.> _(you, 2026-11-28)_
- **D2** <The decision.> <Why.> _(AI, 2026-11-28)_

## Known gaps

- <What is missing or wrong today.>

## Planned

### <Step or feature>

- Acceptance criteria
  - [ ] <One observable result. Each one becomes a test.>
- Seams: <the one or two entry points the tests call>
- Out of scope: <what this step does not do>
- Open
  - [ ] <A question that blocks this step>
```

- Number decisions D1, D2 and so on, and never reuse a number. To replace a decision, add a new one and mark the old one "_Replaced by D7._"
- `by` is `you` when the owner decided, and `AI` when an agent decided and the owner has not confirmed it yet. When the owner confirms, change it to `you`.
- Delete **Planned** when nothing is planned.
