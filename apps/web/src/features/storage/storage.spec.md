# Storage

## Purpose

The local database under every feature. On the web, records go in IndexedDB and media files go in OPFS (see `sources`). In the desktop app, both are plain files in the library folder (see `apps/desktop/desktop.spec.md`).

**Depends on:** `desktop` (only `getDesktopBridge()`, to pick a store), and the `Source` and `Collection` types. **Used by:** every domain. See `apps/web/ARCHITECTURE.md`.

## Behavior

- Guests use the `mado` database and the OPFS root.
- A signed-in user uses `mado:account:<id>` and the OPFS folder `account-<id>`. Accounts on the same device never see each other's data.
- `getAccountDirectory()` returns that OPFS folder. Inside it, `media/` holds source files (see `sources`) and `exports/` holds export zips on browsers without a save picker, removed by a later export once they are an hour old (see `export`).
- `readStorageUsage()` returns the bytes this site uses and the most it may use (`quota`, null if the browser gives none) from `navigator.storage.estimate()`, or null if the browser can't say. The numbers cover the whole site, not one account, and the browser rounds it. `formatBytes()` turns bytes into B, KB, MB, GB or TB (see `settings`).
- Records are read and written only through `getLibraryStore()`, which returns a `LibraryStore` (`library-store.type.ts`): list, get, put and delete collections and sources, list the sources of one collection, and `addSource`, which fails if the id exists. On the web it is `indexedDbLibraryStore`. In the desktop app it is the bridge's `library`, so there is no IndexedDB there.
- `guestLibraryStore` and `getGuestDirectory()` read the guest library while an account is open, for the copy in `import.spec.md`. The store has only list and get, so nothing can write to the guest library from inside an account.
- `withLibraryLock(task)` runs a read-then-write as one step. It uses the Web Locks API, so a second tab waits too, and falls back to a queue where that API is missing. Never call a locked function from inside another one.
- Stores: `collections`, `sources` and `sync`. `sources` has a multi-entry index on `collectionIds`. `sync` holds one `SyncState` under the key `state` (see `sync.spec.md`).
- If the browser has no IndexedDB or OPFS, the app shows a "storage unsupported" notice instead of breaking.
- After sources are added (drop, paste, a website, or an import), `requestPersistentStorage()` asks the browser to keep the site's data when the disk runs low (`navigator.storage.persist()`). It asks at most once per browser, remembered in `localStorage` under `mado:persistent-storage-asked`, and not at all when the data is already kept. Chrome and Edge answer without a popup; Firefox shows one. It never throws. It does not stop a user who clears site data.

## Decisions

- **2026-10 — One database per account**, chosen by `getStorageAccount()` when the database opens. Separating whole databases is simpler and safer than filtering every query by user.
- **v3 migration — `collectionId` became `collectionIds`**, and sources gained `name`, `url`, `note` and `tags`. The migration runs inside the upgrade transaction, so it all works or nothing changes.
- **A `VersionError` opens the database at its current version** instead of failing. This happens when another tab or a newer build already upgraded it.
- **2026-11 — Font sources added an optional `font` field to source records, with no migration.** No store or index changed. A font's top-level `storageKey` is `null`; each style's file is in `media/<font.faces[].storageKey>`, so code that deletes a source's files must read both (`toStorageKeys` in `source.actions.ts`).
- **2026-10 — Text sources added an optional `text` field to source records, with no migration.** No store or index changed, and old records simply have no `text`. The text body is kept in IndexedDB, not OPFS (see `sources.spec.md`).
- **2026-11 — Records go behind `LibraryStore`, and read-then-write steps take `withLibraryLock`.** A desktop store can't hold an IndexedDB transaction open across IPC, so the transaction became a lock. The lock keeps what the transaction gave us: two edits at once don't lose one. The existing test "applies add and remove to the stored lists, not to a stale copy" caught this.
- **Deleting a collection is no longer one transaction.** The collections are marked deleted in one write first, then their sources go to the trash branch by branch. A failure in the middle is finished on the next collection list (see `collections.spec.md`).
- **2026-11 — `deletedAt` on collections added with no migration,** like `color`. No store or index changed, and old records read as `null`.
- **2026-11 — `palette` on sources added with no migration.** It is optional and filled when the detail panel first shows a source. Tags made with the old fixed facets were not converted, because there were no users yet.
- **2026-11 — `suggestedTags` on sources added with no migration.** It is optional, no store or index changed, and a missing value reads as `[]`. The desktop `SCHEMA_VERSION` stays 1 for the same reason.
- **2026-12 — `reviewedAt` on sources added with no migration.** It is optional, and a missing value means the source still waits in Review (see `review.spec.md`).

- **2026-12 — Ask for persistent storage once, after the first save** _(AI)_. A free library lives only in this browser, so the browser must not delete it by itself. Asking on page load would show Firefox's popup before the user has anything to keep, and asking on every save would show it again after a dismissed popup.

- **2026-11 — v4 adds the `sync` store.** It holds what sync knew at its last run, so it lives in the account's database next to the records. It is not a library record, so it skips `LibraryStore`, and the desktop app does not have it yet.

- **2026-12 — The guest library is read by name, not by switching the account** _(AI)_. `setStorageAccount` is shared by the whole page, so switching it for a moment would send another save, or a sync, to the wrong library.

## Rules for changes

- Changing a store or index means raising `DATABASE_VERSION` and adding a migration step guarded by `event.oldVersion`.
- Never read data across accounts. The one exception is the guest library, read only, through `guestLibraryStore` and `readGuestMediaFile`. Records go through `getLibraryStore()`, and the web's IndexedDB code goes through `openDatabase()` and `getAccountDirectory()`.
- A new store operation must be added to `LibraryStore`, the IndexedDB store, and the main process (`apps/desktop/src/main/library-records.js`, plus the method lists in `ipc.js` and `preload.cjs`).
