# `@repo/eslint-config`

Shared ESLint configs, and the rules that turn the written conventions into lint errors.

| File                | What it holds                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `base.js`           | The base config for `apps/api` and `packages/ui`. Parses TypeScript with `typescript-eslint`                             |
| `react-internal.js` | `base.js` plus browser globals and React hooks rules                                                                     |
| `import-sort.js`    | Import order, shared with `apps/web`                                                                                     |
| `conventions.js`    | The `conventions/file-name`, `conventions/import-boundaries` and `conventions/component-name` rules, and `readDomainMap` |

`AGENTS.md` (Checks) lists which convention each rule checks. Run the rule tests with `pnpm --filter @repo/eslint-config test`.

## Decisions

- **D1** The convention rules are small local rules, not `eslint-plugin-boundaries` or dependency-cruiser. Adding any package to the workspace re-resolves the `latest` TanStack specifiers in `apps/web` and bumps about 50 lockfile entries, and a local rule needs no import resolver because cross-folder imports use `#/`. _(AI, 2026-12-08)_
- **D2** The domain map rule reads its allow list from the mermaid graph in `apps/web/ARCHITECTURE.md`, so the doc and the check cannot drift. _(AI, 2026-12-08)_
- **D3** Tests are exempt from the domain map, because a test may wire several domains together to prove a flow. Today `storage-account.test.ts` imports `search`. _(AI, 2026-12-08)_
- **D4** `apps/api` and `packages/ui` lint their TypeScript with only the convention rules. Before this, their `eslint .` linted only `eslint.config.*`; running the base rules on TypeScript adds 400+ warnings in the API alone. `apps/api` now lints with `--max-warnings 0`, like `packages/ui`, because `eslint-plugin-only-warn` turns every error into a warning. _(AI, 2026-12-08)_ _Replaced by D5._
- **D5** `apps/api` and `packages/ui` parse TypeScript with `typescript-eslint` (the version `apps/web` uses), so the base rules, import sorting and the React hooks rules run on it. The 400+ warnings in D4 came from parsing TypeScript with a JavaScript parser. `typescript-eslint`'s `eslintRecommended` turns off the core rules TypeScript already checks, such as `no-undef`, and `@typescript-eslint/no-unused-vars` replaces `no-unused-vars`, which flags parameter names inside function types. Linting is not type-aware, because no rule here needs types. `typescript` is pinned to 6.0.3 here, because `typescript-eslint` needs the JavaScript API that TypeScript 7 drops. _(AI, 2026-12-09)_
- **D6** `conventions/component-name` comes from view-source-motion's rule of the same name. It only checks names that are PascalCase, so a constant such as `LANDING_H2` is skipped. `apps/web` turns it on for `components/`, `features/` and `routes/**/-components/`, not for route files, because those export TanStack's `Route`. `packages/ui` keeps the names of shadcn/ui and Base UI, such as `DialogContent`, so it does not turn it on. _(AI, 2026-12-18)_
- **D7** The Reuse UI check is a `no-restricted-syntax` selector in `apps/web/eslint.config.js`, the same one view-source-motion uses, not a convention rule: one selector is enough. It skips `packages/ui`, because that is where the parts style their own elements. A file of one-off controls goes in its ignore list; a file with one such line disables the rule on that line, so the rest of the file stays checked. _(AI, 2026-12-18)_

## Known gaps

- ESLint sees only `.ts` and `.tsx` files, so the file-name rule does not check `.md` and `.css` names.
