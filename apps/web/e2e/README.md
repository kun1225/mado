# Web E2E tests

Playwright tests that drive the main user flows of the web app in headless Chromium, so a change that breaks one shows up before a person finds it.

```sh
pnpm --filter web exec playwright install chromium   # once per machine
pnpm --filter web e2e                                 # all flows
pnpm --filter web e2e tags                            # one file
pnpm --filter web exec playwright show-trace test-results/<test>/trace.zip   # after a failure
```

Playwright starts its own Vite on port 3299 and stops it at the end. It fails if something else holds the port.

## Flows

| File                   | What it proves                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `add-source.e2e.ts`    | An added PNG and JPG show as cards in the library grid                                        |
| `tags.e2e.ts`          | A tag added in the detail dialog filters the library through `?tags=`                         |
| `collections.e2e.ts`   | A new collection, renamed, holds a source added from the detail dialog                        |
| `search.e2e.ts`        | Search finds a source by its name, and Enter opens it                                         |
| `copy-image.e2e.ts`    | Cmd/Ctrl+C and "Copy image" put a PNG on the clipboard, read back as pixels                   |
| `trash.e2e.ts`         | A deleted source goes to the trash and comes back with "Put back"                             |
| `review.e2e.ts`        | Review shows one source at a time; Keep stays in the library, Delete leaves it                |
| `svg-safety.e2e.ts`    | An SVG with a script shows as a card, and opened in its own tab its script has no Mado origin |
| `export-import.e2e.ts` | An exported zip, unzipped, imports into an empty library with its collection                  |

## Writing a test

- Every test starts from an empty library. Playwright gives each test a new browser context, so IndexedDB and OPFS are empty.
- Start with `openLibrary(page)` from `library.ts`. After a `reload` or `goto`, call `waitForHydration(page)`. The server renders buttons before React attaches handlers, and a file set before that is lost.
- Add files with `addFiles(page, [...])`, which sets them on the hidden file input. The OS picker cannot be driven.
- Find elements by role and accessible name. Use web-first assertions (`await expect(locator).toBeVisible()`), never `waitForTimeout`.
- Fixtures in `fixtures/` are solid-color images made for these tests; `script-badge.svg` is a blue box whose script records where it ran. Add only files you made yourself.

## Decisions

- **D1** Tests are named `<flow>.e2e.ts`, not `.test.ts`, so Vitest never picks them up and the role says what they are. _(AI, 2026-12-08)_
- **D2** `retries: 0`. A flaky test must fail and be fixed, not pass on a second try. _(AI, 2026-12-08)_
- **D3** `reuseExistingServer: false`. Driving a server the run did not start could write into someone's library, and port 3299 belongs to this suite. _(AI, 2026-12-08)_
- **D4** The web server gets `VITE_DEV_AUTH_BYPASS=true` and every `VITE_FLAG_*` set to `false`. Variables already in the environment beat `apps/web/.env`, so a local `.env` cannot turn sign-in or sync on. _(AI, 2026-12-08)_
- **D5** The export test removes `window.showSaveFilePicker` before the page loads. Headless Chromium cannot drive Chrome's "Save as" window, so the test takes the OPFS path that Safari and Firefox use. _(AI, 2026-12-08)_
- **D6** The export test unzips with the `unzip` command, which macOS and the GitHub Ubuntu runners have, instead of adding a zip library. _(AI, 2026-12-08)_
- **D7** A `warm-up` setup project opens the library once before the flows, with its own 3-minute timeout. Vite compiles the client on the first visit, and on a busy machine that alone passed one test's 60 seconds. _(AI, 2026-12-08)_
- **D8** The blocked-clipboard test fakes the refusal, because headless Chromium shows no permission prompt to refuse. _(AI, 2026-12-15)_

## Known gaps

- Chrome's "Save as" path of export is not tested (D5).
- Website sources are not tested: they need the API on port 4000.
- Drag and drop, paste and video are not tested. Only the file input is.
- Only Chromium runs. Safari and Firefox are not checked.
