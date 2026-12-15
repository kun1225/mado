# Web App Architecture

How the domains in `src/features/` fit together. For the behavior of each one, read its `<feature>.spec.md`.

## Layers

Every domain uses the same four layers. Each layer only calls the layer below it.

```text
routes/ + features/<x>/components/   UI: pages compose features; dialogs, cards and panels belong to a domain
        │  calls hooks
features/<x>/<topic>.hooks.ts         React Query: cache keys, mutations, toasts
        │  calls actions
features/<x>/<topic>.actions.ts       Domain logic: validate (zod), read and write records
        │
features/storage/            LibraryStore: IndexedDB on the web, files in the library folder on desktop  ·  OPFS (account folder in storage-directory.ts, media in sources/source-media.ts)
```

- The UI never touches IndexedDB or OPFS directly.
- Actions get records only from `getLibraryStore()`. In the desktop app that store is `window.madoDesktop.library`, which the Electron main process answers from files (see `apps/desktop/desktop.spec.md`).
- Actions don't know about React. They are plain async functions and are tested with `fake-indexeddb`.
- Hooks own cache invalidation. After a write, they refresh every query that the change can affect.
- `src/hooks/` holds hooks with no domain (`useInView`, `createLocalPreference` for look choices in `localStorage`, `createProgressStore` for import and export progress). Any feature may use them, and they import no feature.

## Domain map

```mermaid
graph LR
  auth -->|sets the account| storage
  auth -->|which sign-in methods are on| flags
  legal -->|site origin| landing
  settings -->|auth forms, sign-out| auth
  settings -->|which sign-in methods are on| flags
  settings -->|General tab: folder sources, folder look| collections
  settings -->|Data tab| export
  settings -->|Data tab, Account tab: copy the guest library| import
  settings -->|Feedback tab| feedback
  settings -->|Shortcuts tab, ? key| shortcuts
  settings -->|file sizes by kind, General tab: source names| sources
  settings -->|storage estimate, formatBytes| storage
  export -->|records, media files| sources
  export -->|records| collections
  export -->|account folder| storage
  import -->|library.json schema| export
  import -->|createSource, media files, compression| sources
  import -->|types only| collections
  import -->|ids, records, the guest library| storage
  import -->|no guest library on desktop| desktop
  sources --> storage
  collections --> storage
  sources -->|collectionKeys, Collection type, folder sources setting| collections
  collections -->|counts, previews, deletes| sources
  search -->|types only| collections
  search -->|types only| sources
  search -->|account for recent searches| storage
  storage -->|getDesktopBridge| desktop
  storage -->|Source and Collection types| sources
  storage -->|Source and Collection types| collections
  landing -->|collection card and dialogs in demos| collections
  sources -->|media and site preview on desktop| desktop
  sources -->|select all, copy, delete keys| shortcuts
  desktop -->|LibraryStore type| storage
  desktop -->|invalidateAfterSourceChange| sources
  settings -->|Library folder row, no quota| desktop
  sync -->|records, the sync store| storage
  sync -->|hardDeleteSources, media files, invalidateAfterSourceChange| sources
  sync -->|Collection type| collections
  sync -->|is the flag on| flags
  sync -->|skip on desktop| desktop
  sync -->|the user's plan| auth
  canvas -->|tags, palettes, card media, detail dialog| sources
  canvas -->|theme choice| settings
  review -->|sources, delete with Undo, media, text and font views| sources
  review -->|records| storage
  review -->|keep and delete keys| shortcuts
```

`pnpm lint` reads the arrows of this graph and fails when a domain imports a domain it has no arrow to. To add a dependency, add the arrow here and a row or a reason in the table below. Tests are exempt, so a test may wire several domains together.

| Domain        | Depends on                                                                                                   | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth`        | `storage`, `flags`                                                                                           | Sets the account, which picks the database and the OPFS folder; reads which sign-in methods are on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `flags`       | none                                                                                                         | Reads feature flags from env; any domain may read them, and they read no domain                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `desktop`     | `sources`, `storage`                                                                                         | The `window.madoDesktop` bridge type, `getDesktopBridge()` (the one place that asks "are we on desktop?"), and the hooks for the library folder and live reload. It only exists in the Electron app; on the web the bridge is `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `storage`     | `desktop`, `sources`, `collections`                                                                          | The base layer. It only asks `desktop` whether a bridge exists, to pick the IndexedDB store or the folder store, and uses the `Source` and `Collection` types for the records it stores                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `settings`    | `auth`, `collections`, `desktop`, `export`, `feedback`, `import`, `flags`, `shortcuts`, `sources`, `storage` | The panel hosts Google sign-in (and the paused email forms) and sign-out; it owns the theme choice (browser-wide, not per account, so it needs no other domain); the General tab shows the folder sources switch from `collections`; the Data tab shows storage used (file sizes from `sources`, the browser estimate from `storage`, or on desktop the Library folder row from `desktop` and no quota) and starts an export or an import; the Account tab copies the guest library through `import`; the Feedback tab shows the form from `feedback`; the Shortcuts tab shows the list from `shortcuts`, and the `?` key opens it; it owns no other data |
| `sources`     | `storage`, `collections`, `desktop`, `shortcuts`                                                             | Stores records and files; uses `collectionKeys` to refresh counts, the `Collection` type for nesting, and the folder sources setting to pick a collection's sources; on desktop, reads and writes media and previews sites through the bridge; the grid listens for select-all and delete through `useShortcuts`                                                                                                                                                                                                                                                                                                                                          |
| `collections` | `storage`, `sources`                                                                                         | Counts, previews and deletes go through `source.actions` (`countSourcesByCollection`, `collectBranchIds`, `softDeleteSourcesInCollection`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `search`      | `collections`, `sources`, `storage`                                                                          | Types only for the data; the account keys the recent-search list                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `export`      | `collections`, `sources`, `storage`                                                                          | Reads every record and media file; builds the zip in the account's OPFS folder when there is no save picker                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `import`      | `export`, `sources`, `collections`, `storage`, `desktop`                                                     | Reads `library.json` with export's schema; saves files through `sources`; writes records with their own ids; copies the guest library into the open account with `guestLibraryStore` (`storage`) and `readGuestMediaFile` (`sources`), except on desktop, which has no accounts                                                                                                                                                                                                                                                                                                                                                                           |
| `feedback`    | none                                                                                                         | Sends a message to the API; it stores nothing on the device                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `landing`     | `collections`                                                                                                | The page at `/` shows a picture of the library built from static files in `public/landing`, so it reads no local data. Its demos reuse the store-free folder (`collection-pocket.tsx`) and, on the first right-click, the dialogs from `collections`. It lives outside `(app)`, so it skips the session check                                                                                                                                                                                                                                                                                                                                             |
| `legal`       | `landing`                                                                                                    | `/privacy` and `/terms` are static pages outside `(app)`, so they skip the session check. They read `LANDING_SITE_ORIGIN` for their canonical links                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `shortcuts`   | none                                                                                                         | Decides what a key press means (one pure function) and holds the list shown in Settings. The action dock (search), the source grid (select all, copy, delete) and the settings dialog (`?`) listen through `useShortcuts`; it reads no data                                                                                                                                                                                                                                                                                                                                                                                                               |
| `sync`        | `storage`, `sources`, `collections`, `flags`, `desktop`, `auth`                                              | Reads and writes records through `getLibraryStore()` and keeps `SyncState` in the account's `sync` store; a pulled tombstone goes through `hardDeleteSources`, so files go too; reads and writes media files with `readMediaFile` and `writeMediaFile` to move them through R2; refreshes the sources and collections queries through `invalidateAfterSourceChange`; skips the desktop app, whose folder syncs later, and free accounts (`AuthUser.plan`)                                                                                                                                                                                                 |
| `canvas`      | `sources`, `settings`                                                                                        | The tag canvas reads every source through `useAllSources`, groups tags with `countTags` and `groupTagCounts`, works out missing palettes with `readSourcePalette` and `useSaveSourcePalette`, draws small copies of the card images from `readMediaFile` and opens `SourceDetailDialog`. It reads the theme choice from `settings` for React Flow's color mode. It stores nothing of its own                                                                                                                                                                                                                                                              |
| `review`      | `sources`, `storage`, `shortcuts`                                                                            | Reads every source through `useAllSources`, deletes through `useDeleteSource` (trash and Undo), and shows media, text and fonts with the hooks and views from `sources`; writes `reviewedAt` on the record through `getLibraryStore()`; Keep and Delete listen through `useShortcuts`                                                                                                                                                                                                                                                                                                                                                                     |

**Known coupling:** `collections` and `sources` import each other, in both actions and hooks. It works because nesting rules (`collectBranchIds`) live in `sources`. If this grows, move the shared nesting helpers into `collections` or a small shared module.

## Web app installation

The root document links to the static `public/manifest.webmanifest` and app icons. The installed app opens `/library` in a standalone window using the existing web storage and account flows. There is no service worker or offline startup path yet. See [PWA](src/features/pwa/pwa.spec.md).

## Outside the app

| Call                                                    | Where                              | Why                                                                                                                                                     |
| ------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/auth/get-session`                             | `auth/auth-session.ts` (server fn) | Session check, once per `(app)` page load; skipped when every sign-in flag is off                                                                       |
| `better-auth` client                                    | `auth/auth-client.ts`              | Google sign-in, sign-out, renaming the account (and email forms when turned on)                                                                         |
| `POST /api/v1/sites/preview`, `/image`                  | `sources/source-media.ts`          | Site metadata, embed mode, OG image (the browser can't fetch these because of CORS)                                                                     |
| `POST /api/v1/feedback`                                 | `feedback/feedback.actions.ts`     | Saves a feedback message and email in Postgres, at most 5 per IP an hour                                                                                |
| `GET /api/v1/sync/changes`, `POST /api/v1/sync/push`    | `sync/sync.actions.ts`             | Pulls and pushes library records for the signed-in paid account (same origin, so the session cookie goes along); 403 for a free account                 |
| `POST /api/v1/sync/files/upload-urls`, `/download-urls` | `sync/sync.actions.ts`             | Signed R2 URLs for the account's files. Answers 507 when an upload would pass the storage limits; download URLs only for files an upload was signed for |
| `PUT` / `GET` on the signed R2 URL                      | `sync/sync.actions.ts`             | Moves file bytes straight between the browser and R2, never through the Worker                                                                          |

The API lives in `apps/api`. Everything else stays on the device, unless sync is on.

## Key flows

### Desktop library startup

Electron reads the saved library path before opening the window. Without a valid config, it creates and saves the default `Documents/mado` library using the system Documents path. A saved path always wins; if that folder is missing, the desktop gate asks the user to choose a folder or create an empty library again at the saved path, and never creates one without a click. Opening a folder takes `.mado-lock`, then brings `mado.json` up to the current schema version, then reads the records; a held lock, a too-new or a broken `mado.json` returns `status: 'blocked'`, and the gate says why. Settings can switch libraries, and offers to copy the old library into an empty new folder; the old files are never moved.

### Landing intro

The route composes the landing sections. `landing-header.tsx` owns the header and section tracking; `landing-hero.tsx` owns the animated gallery. They share the hero element ref so the header changes its background when the hero ends.

The landing route owns a Lenis instance for smooth wheel scrolling and anchor links. Its automatic frame loop and listeners are destroyed when leaving the page. Lenis respects reduced motion, allows nested scroll areas, and pauses when root overflow is hidden during the intro or a dialog.

The landing intro clips an overlapping cluster into a rounded rectangular opening, then expands the opening, fades out the wordmark, and spreads the same tiles to their hero float positions at the same time. `introClusterFloat` and `mixFloat` share `spread` with the existing scroll-to-library move. Reduced motion skips the intro.

The features stage uses the same section scroll progress for the pain sentence's word-by-word fade, rise and blur reveal, then triggers a 400ms crossfade into the feature demos at a fixed scroll threshold, independent of further scrolling. Word motion values update without React renders; reduced motion removes the rise and blur.

### Action dock scrolling

`ActionDock` uses `useHideOnScroll` to hide after 200px of downward scrolling and return on upward scrolling. CSS limits scroll hiding to `prefers-reduced-motion: no-preference`, so the dock stays visible during scrolling with reduced motion enabled, including before hydration and when the preference changes. Focus inside the dock also keeps it visible.

### Add a source

```text
drop / paste / action dock
  → useSourceDropzone / usePasteSource            (sources hooks)
  → useCreateSources → createSources              each file saved on its own
      → writeMediaFile (OPFS) → put record (IDB)
  → onSuccess: compressSource, queued one at a time
      → runCompression: write a new key, swap it in only if the record still has the old one, delete the loser
  → invalidate sources + collections queries      counts and previews update
```

A pasted URL goes `createWebsiteSource` → `fetchSitePreview` (API) → save the OG image or the X video.

Font files take a side road inside `createSources`:

```text
createSources → split font files out → groupFontFiles (font-source.ts, family from the file name)
  → createFontSource per family (font.actions.ts)
      → per file: check size, load with FontFace, skip a repeated style → writeMediaFile under its own key
      → put one record: kind 'font', storageKey null, font.faces[] with each key
card / viewer → useFontFaces (font.hooks.ts) → readMediaFile → FontFace → document.fonts
  family `mado-font-<sourceId>`, one face per style, loaded once per session
sidebar → updateFontSample / updateFontCover / removeFontFace (inside withLibraryLock)
dialog drop or "Add styles" → useReplaceSourceDropzone → addFontFaces (same busy key as replace)
```

### Tags and the tag filter

```text
detail panel tag field (shadcn Combobox) → searchTags(countTags(all sources), typed) → list
  pick / Enter → normalizeTag (source-tags.ts)    bad → inline error
  → useUpdateSource({ addTags, removeTags, removeSuggestedTags }) → updateSource
      → withLibraryLock: read the record, apply add/remove lists, drop suggestions that are now tags, save
Settings → Tags: drag (dnd-kit) or the group menu → useChangeTagGroup → changeTagGroup
  → withLibraryLock: planTagRenames from every stored tag, rewrite it on every source (trash too), merge repeats, one putSources
  → a ?tags= filter holding a renamed tag follows the new name
Filter menu → useSourceTagFilter → ?tags=a,b in the URL
  → library or collection page: filterSourcesByTags(sources, picked, openSourceId)   AND, in memory; the open source stays
  → SourceGrid gets the filtered list, so the detail dialog's prev/next follow it
detail panel shows a source with no palette → readMediaFile → computePalette (source-palette.ts, mediabunny loaded on demand for a video frame)
  → saveSourcePalette (skipped if storageKey changed meanwhile)      replacing the file clears palette
```

### Tag canvas

```text
/library/canvas → TagCanvas → useTagCanvas
  → useAllSources → keep sources with tags
  → layoutTagCanvas (pure, ids and tags only)       groupTagCounts(countTags) → a hub per group
      → each tag: cards in rings around it (6, 12), first 12 by id, then "+N"
      → tags on a ring around their hub, sized so no circle touches another → groups in rows
  → withGradients: toLabelGradient(the palettes of each label's sources)   repaints, never moves
  → <ReactFlow> no drag, no select; nodeOrigin at the center; hidden center handles for the lines
useFillMissingPalettes(tagged sources): one at a time → readSourcePalette → useSaveSourcePalette
  → the palette goes into the cached sources, no refetch → the next missing one; unmount stops it
source card → loadTagCanvasImage: a 384 px copy per source, in memory   or the original (video, GIF, SVG, small)
card click → useSourceDetail ?source=id → SourceDetailDialog   ·   "+N" → /library?tags=<tag>
```

### Review

```text
/library/review → ReviewPanel → useReview
  → useAllSources → keep those with no reviewedAt → pick one at random, hold it until it is decided
  → Keep / K         → keepSource: set reviewedAt inside withLibraryLock
  → Delete / ⌫       → useDeleteSource: trash + Undo toast
  → sources refetch  → the decided one is out of the list → pick the next
none left → "All reviewed" → Review everything again → restartReview: clear reviewedAt, one putSources
```

### Replace a source's file

```text
toolbar / viewer / panel thumbnail
  → useReplaceSourceDropzone   one shared busy state (REPLACE_MUTATION_KEY)
  → replaceSourceFile
      → write the new file under a new key
      → in one transaction: decide the kind from fresh data, save the record
      → delete the old file
  → compressSource (the same queue as above)
```

### Delete a collection

```text
collection page "…" menu  or  card context menu
  → confirm dialog → useDeleteCollection → deleteCollection
  → one transaction over collections + sources:
      for the collection and every folder below it:
        softDeleteSourcesInCollection   trash the sources only here, detach the rest
        delete the collection
  → refresh collections + sources + trash
  → from the collection page: navigate to /library. From a card: stay.
```

### Edit a collection from its card

```text
right-click / long-press a CollectionCard
  → CollectionContextMenu (MorphContextMenu from @repo/ui)
  → Rename / Change color / Delete → its dialog
  → useUpdateCollection → updateCollection (zod-checked)   or   the delete flow above
  → update the list and detail caches in place
```

### Sync

```text
(app) route → useLibrarySync(authUser)      skipped: guest or free plan
  page load            → isFirstSync? then pages wait (useIsFirstSyncRunning → skeletons) → syncNow
  a mutation settles   → syncAfterEdit (one more run after the running one)
  window focus, tab visible, back online → syncNow (joins the running one)
  → one run at a time, across tabs: navigator.locks "mado-sync:<account>"
  → runSync      skipped: flag off, no account, or desktop
  → readSyncState (IndexedDB store sync)
  → pull: GET /sync/changes?since=cursor&anchor=newest known record, every page
      → reset (the database went back in time): empty SyncState, pull again from 0
      → skip versions this device already knows (its own pushes)
      → download missing files of pulled sources (signed GET, 4 at a time) → writeMediaFile   before the records
      → withLibraryLock: put live records · then hardDeleteSources / deleteCollections for tombstones
      → saveSyncState after each page; hasPulled once the last page is in
  → fill: every local source's file missing here or with another size → signed GET (only keys the cloud has) → writeMediaFile
  → upload: every local file not in SyncState.files (key:size) → signed PUT locked to its size → saveSyncState
      → 507 storage-full stops uploading
  → push: listLocalRecords → hash each (sorted keys, SHA-256) → planPush against SyncState
      → keep only changes whose files are in R2 or not on this device, checked now (D6) → batches of ≤ 100 records and 2 MB → POST /sync/push   no lock held
      → accepted: remember version and hash · rejected: write the server copy
      → saveSyncState after each batch
  → if records changed here, or the run failed: refresh sources + collections queries
Every request sends x-mado-account (the local account). The API answers 409 when it is not the session user.
```

### Account switch

```text
every (app) page: beforeLoad → loadPageSession
  → React Query cache (once per page load) → server: get-session
  → client: if the account changed → full reload (stops cross-account writes)
            else setStorageAccount(user.id)
  → openDatabase() and getMediaDirectory() now use that account's database and folder
sign-out → clear the query cache → full reload to /library (the guest library)
```

### Export the library

```text
Settings → Data → Export
  → useExportLibrary → openExportTarget          picker first: browsers allow it only right after a click
      Chrome/Edge: showSaveFilePicker → the user's file
      others:      remove zips over an hour old → new random-named zip in the account's exports/
  → exportLibrary
      → waitForCompressions                        a compression ending later deletes the file a record names
      → fetchAllCollections + fetchAllSources     one snapshot, trash left out
      → buildExportLayout                          pure: folders, safe unique names, library.json
      → makeZip(readZipEntries).pipeTo(file)       one file at a time; a missing file is skipped and listed
      → finish: nothing, or download the OPFS file
  → toast: "Exported N sources." or the error
```

### Import a folder

```text
Settings → Data → Import a folder → <input webkitdirectory> → File[]
  → useImportLibrary → importLibrary
      → readManifest: library.json at the top, checked by exportManifestSchema (broken → plain folder)
      → readExistingIds: every collection and source key, trash included
      → buildImportPlan                     pure
          export folder: keep ids, skip ids already here, any copy of a file will do
          plain folder:  the picked folder and each subfolder → a new collection
      → saveCollections                      one transaction
      → each item, one at a time:
          export folder: writeMediaFile under a new key → add the record (never put)
          plain folder:  createSource
        one failure is counted, a full disk stops it
  → plain-folder sources go to the compression queue
  → refresh sources + collections, toast: "Imported N sources and M collections."
```

### Copy the guest library into the account

```text
Settings → Account, signed in → useGuestLibrarySummary → readGuestLibrarySummary   null (hidden) when empty or on desktop
button → useMoveGuestLibrary → moveGuestLibrary
  → one at a time, across tabs: navigator.locks "mado-guest-library-move"
  → read: guestLibraryStore (database mado) and readGuestMediaFile (OPFS root)      read only, the open account never changes
  → write: getLibraryStore() and writeMediaFile, so always into the open account
      → copyCollections: inside withLibraryLock, only ids the account doesn't have
      → each new source, one at a time: files under the same keys → add the record (never put)
        one failure is counted, a full disk stops it
  → refresh sources + collections, toast
  → paid with sync on: the mutation ended → syncAfterEdit uploads and pushes the copies
```

### Settings panel and email links

```text
⚙ button → ?settings=general → (app)/route.tsx renders SettingsDialog
  → useSettingsSearch parses settings, auth, token, verified, error (zod, bad values dropped)
  → General: the folder sources switch (useShowFolderSources from collections)
  → General: Light / Dark / System radios (useSettingsTheme)
  → Account, guest: SettingsAuthForm   signed in: name, email, Guest library, Sign out
     email paused (default): only "Continue with Google"
     email on: Google button, then the email form (mode from ?auth)
Continue with Google → useGoogleSignIn → signInWithGoogle → POST /api/auth/sign-in/social
  → full-page redirect to Google → /api/auth/callback/google (Better Auth sets the cookie)
  → back to the same page; a fresh load picks the account storage
  → on error: same page + settings=account&error=code; fixed copy, raw text never shown
verify-email link → /library?settings=account&verified=true
reset link        → /library?settings=account&auth=reset-password&token=…
sign-in OK → full reload of the current page without the settings params
```

### Theme

```text
first load → SETTINGS_THEME_SCRIPT in <head> reads localStorage mado:theme
  + prefers-color-scheme → toggles html.dark before the body paints
hydrate → SettingsThemeSync (__root) → useSettingsTheme → createSettingsThemeStore
  → listens to device changes (System only) and storage events (other tabs)
Appearance radio → setPreference → html.dark at once → try save to localStorage
html.dark → .dark tokens in @repo/ui + color-scheme: dark
```

Dark mode accents and focus rings use the light mode background color (`oklch(0.96 0 0)`), with dark text on accent fills.

### Desktop website preview

`SourceDetailViewer` → `DesktopSitePreview` → `getDesktopBridge().sitePreview` → trusted IPC → isolated Electron `WebContentsView`. The renderer sends a request id, HTTP(S) URL, and CSS bounds; the main process validates them and applies its zoom factor. Request ids prevent a late close or load from affecting a newer preview. Native content stays hidden until loading and dialog motion finish. Cleanup closes its web contents on source/dialog exit, renderer navigation, or window destruction. Browser previews retain the iframe/image fallback. Preview sites have no library bridge and use a separate in-memory session with device permissions denied.
