# Sync

A signed-in person on the paid plan sees the same library on every device. Without sync, each library lives only in one browser's IndexedDB and OPFS, so no other device, app or extension can reach it.

**Depends on:** `storage` (`getLibraryStore()`, the `sync` store), `sources` (`hardDeleteSources`, `readMediaFile`, `writeMediaFile`), `auth` (the signed-in account and its plan), `flags`, `desktop` (only to skip the desktop app). **Used by:** the `(app)` route, which starts sync, and the library, collection, canvas and deleted pages, which wait for a new device's first sync. See `apps/web/ARCHITECTURE.md`.

## Behavior

Records and their files sync. Files live in Cloudflare R2, under one folder per account.

- Sync runs only when the `sync` flag is on, someone is signed in on the paid plan, and the app is not the desktop app. Otherwise it sends no request. A free account keeps its library on this device only, like a guest (D23).
- Sync runs when the page loads, after every edit (any mutation that ends, even a failed one), when the window gets focus or the tab becomes visible, and when the network comes back (D25).
- Only one run goes at a time, across tabs too. A focus or load joins the run already going. An edit made during a run gets one more run after it, so the edit is pushed (D26).
- On a device that never pulled this account's library, the library, collection, canvas and deleted pages show a skeleton until the first sync ends, not "Nothing here yet" or "Collection not found". A device that pulled once shows its library at once and syncs behind it. When the first sync fails, the pages show what is on the device (D27).
- A run pulls, fetches missing files, uploads files, then pushes. It pulls every page of `GET /api/v1/sync/changes` since its cursor and writes each record over the local one. Then it downloads every file of a local source that is missing here or has another size, uploads every file R2 doesn't have yet, and pushes each new or changed record and a tombstone for each synced record gone from this device.
- A pulled source's files are downloaded before the record is written, so a card never shows a missing file. A file the cloud doesn't have yet is skipped, the record is written anyway, and the next run tries the file again (D20).
- Every device downloads every file, so the library works offline (D17). A file that reaches the cloud after its record arrives on the next run.
- A record is pushed only when each of its files is in R2 or not on this device at all (D6). This is checked right before the push, so a source added or compressed while files upload waits for the next run.
- A downloaded file whose size isn't the record's is not written. The cloud still has older bytes, and the next run tries again.
- A compressed file gets a new `storageKey`, so it uploads as a new file and other devices download it. When its record is pushed, the server marks the original unused (D28).
- Files of records that synced before files did upload on the next run, from whichever device has them.
- An edit that keeps the file, like a rename, uploads nothing.
- When an upload would pass a storage limit, the API answers `507 storage-full`. The run stops uploading, logs it, and pushes only records whose files are already in R2 (D21).
- A file whose size never matches its record is logged as `Sync waits for …`, because it holds its record back.
- A file no record uses any more stays in R2 for 30 days, then an hourly job deletes it, at most 40 per run (D18).
- The device saves its sync state after every pulled page and every pushed batch, so a run that fails halfway keeps what it already did (D14).
- When a run changes records on this device, the sources and collections queries refresh. A failed run refreshes them too, logs `Sync failed:`, and the next page load tries again.
- When the database goes back in time (a Neon restore, or local dev moved to another branch), the next run starts over. It forgets what it synced, pulls everything again, pushes back each record the server lost, and uploads every file again. The server's copy still wins for records it kept (D1, D24).
- When two devices edit one record, the one that pushes second gets the server's copy (D1).
- A source deleted for good on one device is deleted on the other, with its files.
- `saveCount` never syncs (D8), so a new count alone pushes nothing.
- Pushes go out in batches of at most 100 records and 2 MB. Files move 4 at a time.
- Signing in doesn't sync the guest library. Settings, Account has a button that copies it into the account (D16, see `import.spec.md`), and the copies then sync like any other save.

### The server

```text
GET  /api/v1/sync/changes?since=<version>&anchor=<id>&anchorVersion=<version>
  → { records: [{ id, kind, data, version }], cursor, more, reset: false }   at most 500 per page
  → { records: [], cursor: 0, more: false, reset: true }   the anchor is gone or older (D24)

POST /api/v1/sync/push   { changes: [{ id, kind, baseVersion, data }] }   at most 500, 4 MB
  → { results: [{ id, status: 'accepted', version } | { id, status: 'rejected', record }] }
```

```text
POST /api/v1/sync/files/upload-urls   { files: [{ key, sizeBytes }] }   at most 100
  → { urls: [{ key, url }] }   signed PUT, 15 minutes, only for that size
  → 507 { error: 'storage-full' } when the files would pass a limit; nothing is signed

POST /api/v1/sync/files/download-urls { keys: [key] }   at most 100
  → { urls: [{ key, url }] }   signed GET, 1 hour, only for keys an upload was signed for
```

- Every route answers `401` without a session and `403 paid-plan-required` for a free account, and exists only when the API's `sync` flag is on (D23).
- Every request names the account whose library the device holds, in the `x-mado-account` header. When it is missing or is not the signed-in user, every route answers `409 account-mismatch` and does nothing (D15).
- A file key is letters, numbers, `-` and `_` only, and a size is from 1 byte to 512 MB. The object key is `users/<session user>/<key>`, so one user can't sign a URL for another's files.
- The limits are 8 GB for everyone together and 2 GB per user, set by `R2_MAX_TOTAL_BYTES` and `R2_MAX_USER_BYTES`. A file uploaded again counts only how much it grew. A smaller size never lowers the count, because signing it proves nothing was uploaded. One lock covers every reserve, so two users at once can't both slip under the total.
- Signing an upload for a file marked unused clears the mark, so the cleanup job can't delete the new upload before its record arrives.
- The same key twice in one upload request is a `400 invalid-sync`.
- With the `sync` flag on but an R2 setting missing, the Worker logs `File sync is off:` and serves everything else; the file routes don't exist.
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

Postgres stored_file
  user_id      text, references user.id (deleting the user deletes the rows)
  storage_key  text, primary key (user_id, storage_key)
  size_bytes   bigint, added when an upload URL is signed
  unused_at    timestamp, set when no record uses the file, cleared when one does again

R2 bucket mado-media (production) / mado-media-dev (local)
  users/<userId>/<storageKey>   Standard storage, CORS for the web origin, GET and PUT

Device SyncState, one per account (IndexedDB store `sync`, key `state`)
  cursor    the highest version this device has pulled
  records   Map of id → { kind, version, hash } for each live record as of the last sync
  files     Set of "<storageKey>:<sizeBytes>" known to be in R2 (missing on older states)
  hasPulled true once a pull reached its last page (missing on older states, read as false)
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
- **D17** Every device downloads every file, not only the files it opens. The library works offline, and the device stays the place the library lives. _(you, 2026-12-05)_
- **D18** R2 deletes a file 30 days after no record uses it, so a wrong delete can be undone for a month. The server marks the file when an accepted push drops it from a record, and an hourly cron in the API Worker deletes it. _(you, 2026-12-05)_
- **D19** The device remembers which files are in R2 by `storageKey:sizeBytes`. Compression rewrites a file under the same key and always makes it smaller, so a new size means new bytes. It also uploads files of records that synced before files did, with no special step. _(AI, 2026-12-05)_ _Replaced by D28._
- **D20** Files are downloaded before their record is written, the same rule as D6 on the other side. A file the cloud doesn't have is skipped, so one lost file never blocks sync, and every run looks again across all local sources, so a late file still arrives. The API offers download URLs only for keys in `stored_file`, so a file no device uploaded costs no R2 request. _(AI, 2026-12-05, after a review)_
- **D21** R2 has no spending cap, so the API keeps it inside the free tier. It counts bytes in `stored_file` before signing an upload, and signs `content-length` so R2 refuses any other size. A test against R2 confirmed a different size gets `403`. _(you, 2026-12-05)_
- **D22** The API signs with the S3 API (`aws4fetch`), not an R2 binding. Local dev runs the API on Node, where there is no binding, and the same code then works in both places. _(AI, 2026-12-05)_
- **D23** Only the paid plan syncs. Free is local, paid is cloud (`docs/roadmap.md`), and sync is what puts the library in the cloud, so it costs us money per user. The API checks `user.plan` on every sync route, and the web skips sync for free accounts so they send no request that would fail. _(you, 2026-12-06)_
- **D24** Every pull names the newest record the device knows (pulled or pushed) and its version then. If the server no longer has that record, or has an older version of it, the database went back in time, and the device starts over from an empty sync state. Comparing the cursor with the server's newest version was not enough: writes after a restore can bring the newest version back up, and the device's own pushes are not behind its cursor. A test caught each case. _(AI, 2026-12-06)_

- **D25** Sync runs after every mutation and on focus, not only on page load. With load only, an edit waited until its own device loaded a page again, and the other device saw it only on its next load after that. Every library write goes through a React Query mutation, so the mutation cache is the one place that sees them all. Focus is watched on `window`, not only `visibilitychange`, because two windows side by side change focus but stay visible. _(AI, 2026-12-09)_
- **D26** Runs are single-flight under the Web Lock `mado-sync:<account>`. Tabs share one `SyncState`; two runs at once would save over each other's versions, and the next pull would write old copies over newer edits. A run lists local records only at push time, so an edit saved after that needs its own run, which `syncAfterEdit` queues. _(AI, 2026-12-09)_
- **D27** Only a device that never pulled waits for sync. Its empty library is not the real one, so showing it would flash "Nothing here yet" and then pop in. Everywhere else the device is where the library lives (D17), so it shows at once. `hasPulled`, not `cursor`, marks it, because an account with an empty server library keeps cursor 0. _(AI, 2026-12-09)_
- **D28** Compression writes the smaller file under a new `storageKey`, like a replace, so sync treats it as a new file: it uploads under the new key, other devices download it, and the push that drops the old key marks it unused, so it is deleted after 30 days (D18). The device still remembers files in R2 by `storageKey:sizeBytes`, which also uploads files of records that synced before files did, with no special step. The size stays in the marker and in the download check because records compressed in place by older versions still arrive, and saved sync states already hold such markers. _(AI, 2026-12-09)_

## Known gaps

- A 512 MB download is held in memory as one blob before it is written to OPFS.
- Deleting a user deletes their `stored_file` rows but not their R2 files.
- A signed upload that never finishes still counts against the limits until the file is uploaded or deleted.
- A file whose upload was signed but whose record never arrives is never marked unused, so the cleanup job doesn't delete it.
- A compressed file's original, if it reached R2 before compression ended, still counts against the limits for 30 days, until the cleanup deletes it. Until then both files count.
- A file that arrives after its card is on screen shows after the next page load.
- When a pulled record gets a new `storageKey` (a replaced or compressed file, a removed font style), the old file stays in OPFS on that device.
- A window that stays focused gets other devices' edits only on its next trigger (an edit, focus, or load). The server can't push to it yet.
- A new device's first sync waits for every file of the pulled sources, so a big library keeps the skeleton up until all its files are here.
- A request that stalls holds every later run until the browser gives up on it. Sync requests have no timeout.
- The desktop app doesn't sync.
- A server tombstone deletes a source that a device restored from an old export with the same id. The server's copy wins (D1). The same happens when someone copies the guest library again after deleting a copied source for good: the copy shows, then the next sync removes it.

## Planned

Each step gets acceptance criteria when it is picked up.

4. **Show sync status** in Settings, Account, including when cloud storage is full. (Running at the right times, one run across tabs, shipped: D25, D26.)
5. **Sync the desktop library folder.** `SyncState` lives in the folder, and a folder belongs to one account.
   - [ ] What happens when someone signs in with another account while a linked folder is open?

### Open for the whole feature

- [ ] Is sync free, or part of the paid plan? `docs/roadmap.md` says cloud features are paid, and no paid plan exists yet.
- [ ] Production has Google sign-in off (`FLAG_AUTH_GOOGLE: "false"` in `apps/api/wrangler.jsonc`). When does it turn on?
