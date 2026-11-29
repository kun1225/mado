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
| [`apps/web/src/features/import/import.spec.md`](apps/web/src/features/import/import.spec.md)                     | Import a folder or an unzipped export: ids, skipped files, the folder-to-collection rule                      |
| [`apps/web/src/features/feedback/feedback.spec.md`](apps/web/src/features/feedback/feedback.spec.md)             | The Feedback tab in settings and `POST /api/v1/feedback`: fields, rate limit, why not Google Sheets           |
| [`apps/web/src/features/landing/landing.spec.md`](apps/web/src/features/landing/landing.spec.md)                 | The landing page at `/`: sections, the intro, word reveal, the real library in a "try it" frame               |
| [`apps/web/src/features/legal/legal.spec.md`](apps/web/src/features/legal/legal.spec.md)                         | The Privacy Policy at `/privacy` and Terms of Service at `/terms`: what they promise, and when to update them |
| [`apps/web/src/features/shortcuts/shortcuts.spec.md`](apps/web/src/features/shortcuts/shortcuts.spec.md)         | Keyboard shortcuts: search, select all, delete, the `?` list, and why Space does not open a card              |
| [`apps/web/src/features/pwa/pwa.spec.md`](apps/web/src/features/pwa/pwa.spec.md)                                 | Browser installation, app icons, and current offline limits                                                   |
| [`apps/desktop/desktop.spec.md`](apps/desktop/desktop.spec.md)                                                   | The macOS Electron app: the library folder, files Finder and AI agents can edit, and the bridge               |
| [`apps/web/src/features/projects/projects.spec.md`](apps/web/src/features/projects/projects.spec.md)             | (Planned) Brand projects: brief, picked sources, canvases                                                     |
| [`apps/web/src/features/canvas/canvas.spec.md`](apps/web/src/features/canvas/canvas.spec.md)                     | (Planned) The infinite canvas in a project, and the canvas library choice                                     |
| [`apps/web/src/features/sync/sync.spec.md`](apps/web/src/features/sync/sync.spec.md)                             | One library on every device: records sync now, files in R2 and the guest library move are planned             |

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
