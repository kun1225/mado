# Sync

A signed-in person sees the same library on every device. Without sync, each library lives only in one browser's IndexedDB and OPFS, so no other device, app or extension can reach it.

**Depends on:** `storage` (`getLibraryStore()`, the `sync` store), `sources` (`hardDeleteSources`), `auth` (the signed-in account), `flags`, `desktop` (only to skip the desktop app). **Used by:** the `(app)` route, which syncs on page load. See `apps/web/ARCHITECTURE.md`.

## Behavior

Records sync. Files do not sync yet (step 3).

- Sync runs once on every page load, only when the `sync` flag is on, someone is signed in, and the app is not the desktop app. Otherwise it sends no request.
- A run pulls first, then pushes. It pulls every page of `GET /api/v1/sync/changes` since its cursor and writes each record over the local one. Then it pushes each new or changed record and a tombstone for each synced record gone from this device.
- The device saves its sync state after every pulled page and every pushed batch, so a run that fails halfway keeps what it already did (D14).
- When a run changes records on this device, the sources and collections queries refresh. A failed run refreshes them too, logs `Sync failed:`, and the next page load tries again.
- When two devices edit one record, the one that pushes second gets the server's copy (D1).
- A source deleted for good on one device is deleted on the other, with its files.
- `saveCount` never syncs (D8), so a new count alone pushes nothing.
- Pushes go out in batches of at most 100 records and 2 MB.

### The server

```text
GET  /api/v1/sync/changes?since=<version>
  → { records: [{ id, kind, data, version }], cursor, more }   at most 500 per page

POST /api/v1/sync/push   { changes: [{ id, kind, baseVersion, data }] }   at most 500, 4 MB
  → { results: [{ id, status: 'accepted', version } | { id, status: 'rejected', record }] }
```

- Both routes answer `401` without a session, and exist only when the API's `sync` flag is on.
- Every request names the account whose library the device holds, in the `x-mado-account` header. When it is missing or is not the signed-in user, both routes answer `409 account-mismatch` and do nothing (D15).
- `data: null` is a tombstone. `baseVersion` is null for a record the server never had.
- A change is accepted only when `baseVersion` is the server's version. Otherwise it is rejected with the server's record, or `record: null` when the server has none.
- `since` must be a whole number from 0. A bad `since` or a bad push answers `400 invalid-sync`, and nothing in that push is saved.

### Data shape

```text
Postgres library_record
  user_id   text, references user.id (deleting the user deletes the rows)
  id        uuid, made on the device
  kind      'source' | 'collection'
  data      jsonb, null for a tombstone
  version   bigint, from library_record_version_seq, set on every accepted write
  primary key (user_id, id), index (user_id, version)

Device SyncState, one per account (IndexedDB store `sync`, key `state`)
  cursor    the highest version this device has pulled
  records   Map of id → { kind, version, hash } for each live record as of the last sync
```

## Decisions

- **D1** With an account, the server's copy wins when two devices disagree, for the whole record. There is no merge logic to write. The cost is that when two devices edit the same record while offline, one of the edits is lost. One person rarely does that. _(you, 2026-10, from `docs/roadmap.md`)_
- **D2** The server gives every accepted write a version number from one Postgres sequence. `updatedAt` decides nothing. Device clocks drift, and an edit made offline can arrive hours late. _(AI, 2026-11-28)_
- **D3** A device finds its own changes by comparing a hash of each local record with the hash saved at the last sync. It keeps no log of writes. A hash diff also catches records changed in Finder or by an agent on desktop, permanent deletes, imports that keep an old `updatedAt`, and a crash between a write and its log entry. _(AI, 2026-11-28)_
- **D4** Every kind of record goes in one table, `library_record`, with a `kind` column and the record in `data` (jsonb). The server checks only the fields every client relies on, one schema per kind, and keeps the other fields, so a field added by a newer client survives the trip. A new kind needs one schema on the server and one `SYNC_KINDS` entry on the web, with no new table or route. _(AI, 2026-11-28)_
- **D5** Moving a source to the trash is a normal update of `deletedAt`. A permanent delete becomes a tombstone (`data: null`), and v1 keeps tombstones forever. Moving a source or a folder is a change to `collectionIds` or `parentId`, so it needs no special case. _(AI, 2026-11-28)_
- **D6** A device uploads every file of a record before it pushes the record. No device ever sees a record whose file is missing. _(AI, 2026-11-28)_
- **D7** Files go straight to R2 with presigned URLs, not through the Worker. Mado accepts files up to 512 MB (`MAX_FILE_MB`), and Workers limit the size of a request body. Check the current limit in Cloudflare's docs before building step 3. _(AI, 2026-11-28)_
- **D8** `saveCount` is not synced. It is counted from the sources on every read. _(AI, 2026-11-28)_
- **D9** Sync takes `withLibraryLock` only to write records, never across a network call. A slow network must not block the user's edits. _(AI, 2026-11-28)_
- **D10** Sync sits behind a `sync` flag in the web app and the API, off by default. It also needs a sign-in flag on, because a guest has no server copy. _(AI, 2026-11-28)_
- **D11** No sync library (Replicache, PowerSync, ElectricSQL). Each one brings its own client store, and Mado already has two behind `LibraryStore` (IndexedDB and the desktop folder). Plain `fetch` calls over `LibraryStore` keep both. _(AI, 2026-11-28)_
- **D12** A push takes a per-user Postgres advisory lock, so one user's pushes commit one at a time, in version order. Without it, a device could pull version 11 while version 10 was still uncommitted, move its cursor past 10, and never see it. _(AI, 2026-11-28)_
- **D13** A device skips a pulled record whose version it already knows. That record is the device's own push coming back, and writing it again would undo edits made since. A test caught this: without the skip, a device lost its own new edit on the next run. _(AI, 2026-11-28)_
- **D14** The sync state is saved after every page and every batch, not once at the end. Otherwise a failed later batch drops the versions of the batches before it, and the next pull writes those versions over newer local edits. A lost push reply is not tracked any further. The next run gets a rejection with the server's copy, which is the same data. _(AI, 2026-11-28, from a Codex review)_
- **D15** The client sends the local account id with every request, and the server refuses a mismatch. Another tab can sign in as someone else and swap the session cookie while a run is going. Without the check, one account's records could be saved under the other. _(AI, 2026-11-28, from a Codex review)_
- **D16** Moving the guest library into the account keeps the guest copy, and a button starts the move instead of it happening on its own. A kept copy is a backup if the move goes wrong, and the guest library is still there after sign-out. _(you, 2026-11-30)_

## Known gaps

- Files don't sync yet. A source that came from another device shows a card whose file is missing.
- Sync runs only on page load. Edits made later wait for the next load.
- The desktop app doesn't sync.
- A server tombstone deletes a source that a device restored from an old export with the same id. The server's copy wins (D1).

## Planned

Each step gets acceptance criteria when it is picked up.

3. **Sync files through R2.** Upload a record's files before the record (D6), with presigned URLs (D7). Compression rewrites a file under the same `storageKey`, so a compressed file is uploaded again. Before building, you create the R2 bucket and its API token.
   - [ ] Does every device download every file (works offline, uses disk), or only the files it opens? AI suggests every file for v1.
   - [ ] When a record becomes a tombstone, does R2 delete its files right away, or after a number of days?
4. **Run sync at the right times and show its status** in Settings, Account. Only one run at a time across tabs.
5. **Move the guest library into the account** with a button. The guest copy stays (D16).
6. **Sync the desktop library folder.** `SyncState` lives in the folder, and a folder belongs to one account.
   - [ ] What happens when someone signs in with another account while a linked folder is open?

### Open for the whole feature

- [ ] Is sync free, or part of the paid plan? `docs/roadmap.md` says cloud features are paid, and no paid plan exists yet.
- [ ] Production has Google sign-in off (`FLAG_AUTH_GOOGLE: "false"` in `apps/api/wrangler.jsonc`). When does it turn on?
