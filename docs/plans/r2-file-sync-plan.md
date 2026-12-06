# Sync files through R2

Step 3 of [`sync.spec.md`](../../apps/web/src/features/sync/sync.spec.md). Records already sync. This step makes their files sync too, so a source from another device shows its image, video, thumbnail or font.

**Status (2026-12-05):** built and unit tested, behind `FLAG_SYNC`. Not yet checked end to end in a browser, and migrations `0004` (`stored_file`) and `0005` (`user.plan`) are not applied to the database yet. Only paid accounts sync (D23). What is true now lives in `sync.spec.md` (D17 to D23).

## 1. What changes for the user

- A source added on one device shows its file on the other device after the next page load.
- A compressed or replaced file shows up on the other device too.
- A source deleted for good keeps its files in R2 for 30 days, then they are removed.

## 2. Answers from the owner (2026-12-05)

- **Every device downloads every file.** The library works offline, and the device stays the place the library lives.
- **R2 deletes a file 30 days after no record uses it.** A wrong delete can still be undone for a month, and storage for that time costs almost nothing.

## 3. Shape

```text
browser ──(record JSON)──────────► API Worker ──► Postgres (library_record, deleted_file)
   │       ask for signed URLs ──► API Worker  (signs with the R2 S3 key, never touches the bytes)
   └──(file bytes, PUT / GET)────► R2 bucket   users/<userId>/<storageKey>
```

- **Files go straight to R2 with signed URLs (D7).** Workers cap request bodies (100 MB on Free and Pro, check the docs again when building), and Mado allows 512 MB files.
- **Sign with `aws4fetch`, not the R2 binding.** Local dev runs the API on Node (`server.ts`), where there is no binding. The S3 API works the same on Node and Workers, and `aws4fetch` is small and uses Web Crypto.
- **One object per `storageKey`, under the user's folder.** The server builds the path from the session's user id, so nobody can sign a URL for another user's files.

## 4. Functions to add

### API (`apps/api/src/sync/`)

| Function / file                                     | What it does                                                                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `createR2FileStore(config)` in `sync-file-store.ts` | Returns `{ signUploads, signDownloads, deleteFiles }`. Wraps `aws4fetch`.                                                  |
| `readR2Config(env)` in `sync-file-store.ts`         | Reads `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` with zod. Throws a clear error when absent. |
| `POST /files/upload-urls` in `sync-route.ts`        | `{ files: [{ key, mimeType }] }` (at most 100) → `{ urls: [{ key, url }] }`, signed `PUT`, 15 minutes.                     |
| `POST /files/download-urls` in `sync-route.ts`      | `{ keys: [key] }` (at most 100) → `{ urls: [{ key, url }] }`, signed `GET`, 1 hour.                                        |
| `toFileKeys(data)` in `sync-store.ts`               | The `storageKey` of a source and of each `font.faces[]`.                                                                   |
| `trackRemovedFiles(tx, userId, before, after)`      | Inside `applyChange`: keys in the old record but not the new one go into `deleted_file`. Keys back in use leave it.        |
| `deletedFile` table in `sync.model.ts`              | `(user_id, storage_key)` primary key, `deleted_at`. One migration.                                                         |
| `scheduled()` in `worker.ts`                        | A daily Cron Trigger. Deletes R2 objects whose `deleted_at` is over 30 days old, then their rows.                          |

### Web (`apps/web/src/features/sync/`)

| Function / file                                     | What it does                                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `toSourceFiles(source)` in `sync-files.ts`          | `[{ key, sizeBytes, mimeType }]` for the main file and each font face.                                       |
| `uploadMissingFiles(api, sources, state)`           | Uploads every local file not in `state.files`, then adds it. Saves state after each group.                   |
| `downloadMissingFiles(api, sources)`                | For pulled sources, downloads each file that is missing here or has another size, and writes it to OPFS.     |
| `filesReady(change, state)`                         | True when every file of a change is in `state.files`. A change that is not ready waits for the next run.     |
| `SyncState.files` in `sync.type.ts`                 | `Set` of `"<storageKey>:<sizeBytes>"` known to be in R2. Missing on old states, so it reads as an empty set. |
| `SyncApi.signUploads` / `signDownloads`             | Two more calls on the existing `createHttpSyncApi`, same account header.                                     |
| `hasMediaFile(key, sizeBytes)` in `source-media.ts` | True when OPFS has the file with that size.                                                                  |

## 5. Reused as-is

- `runSync`, `pullChanges`, `pushChanges`, `planPush`, `saveSyncState`, `withLibraryLock` (`sync-actions.ts`).
- `readMediaFile`, `writeMediaFile` (`source-media.ts`).
- `createSyncRouter`'s auth and account-header middleware (D15), `readJsonBody`, the per-user lock in `sync-store.ts` (D12).

## 6. Data flow

```text
Upload:  OPFS media/<key> ──readMediaFile──► PUT signed URL ──► R2 users/<uid>/<key>
                                                        └─► state.files += "<key>:<size>"
Push:    record ──(only when filesReady)──► POST /sync/push ──► library_record
                                                        └─► deleted_file (keys the record dropped)
Pull:    GET /sync/changes ──► record ──► missing file? ──GET signed URL──► R2 ──► writeMediaFile
                                     └─► putSources (after its files are here)
Cleanup: cron ──► deleted_file older than 30 days ──► R2 DELETE ──► remove rows
```

## 7. Control flow of one run

```text
runSync
  pullChanges            per page: download missing files of fresh sources, then write records (as today)
  uploadMissingFiles     every local file not in state.files (also uploads files of records synced before this step)
  pushChanges            planPush, drop changes that are not filesReady, push in batches (as today)
```

Download before write is the same rule as D6 on the other side: no device shows a record whose file is missing. A file R2 answers `404` for is skipped and logged, and the record is written anyway, so one lost file never blocks sync.

## 8. Pseudo code

```ts
// sync-files.ts
export async function uploadMissingFiles(api, sources, state) {
  const missing = sources
    .flatMap(toSourceFiles)
    .filter((file) => !state.files.has(marker(file)));
  let current = state;
  for (const group of chunk(missing, 100)) {
    const urls = await api.signUploads(
      group.map(({ key, mimeType }) => ({ key, mimeType })),
    );
    await mapWithLimit(group, 4, async (file) => {
      const body = await readMediaFile(file.key).catch(() => null);
      if (!body) return; // deleted since we listed it
      await putOrThrow(urls.get(file.key), body, file.mimeType);
    });
    current = {
      ...current,
      files: new Set([...current.files, ...group.map(marker)]),
    };
    await saveSyncState(current);
  }
  return current;
}

export async function downloadMissingFiles(api, sources) {
  const missing = await filterAsync(sources.flatMap(toSourceFiles), (file) =>
    hasMediaFile(file.key, file.sizeBytes).then((has) => !has),
  );
  for (const group of chunk(missing, 100)) {
    const urls = await api.signDownloads(group.map((file) => file.key));
    await mapWithLimit(group, 4, async (file) => {
      const response = await fetch(urls.get(file.key));
      if (response.status === 404)
        return console.error(`Sync file missing in R2: ${file.key}`);
      if (!response.ok)
        throw new Error(
          `Downloading ${file.key} failed with ${response.status}`,
        );
      await writeMediaFile(
        file.key,
        new File([await response.blob()], file.key, { type: file.mimeType }),
      );
    });
  }
}

function filesReady(change, state) {
  return (
    change.data === null ||
    toSourceFiles(change.data).every((file) => state.files.has(marker(file)))
  );
}

const marker = (file) => `${file.key}:${file.sizeBytes}`;
```

```ts
// sync-store.ts, inside applyChange after the version check
await trackRemovedFiles(tx, userId, current?.data ?? null, change.data);

async function trackRemovedFiles(tx, userId, before, after) {
  const kept = new Set(toFileKeys(after));
  const removed = toFileKeys(before).filter((key) => !kept.has(key));
  if (removed.length) insert deleted_file (userId, key, now()) on conflict do nothing;
  if (kept.size) delete from deleted_file where user_id = userId and storage_key in kept;
}

// worker.ts
async scheduled() {
  const rows = select from deleted_file where deleted_at < now() - 30 days limit 1000;
  for (const row of rows) await fileStore.deleteFiles(row.userId, [row.key]); // 404 is fine
  delete those rows;
}
```

The marker uses the size because compression rewrites a file under the same `storageKey` and always makes it smaller. A new size means new bytes, so the file uploads again, and the other device downloads it again.

## 9. Stay inside the free tier

The owner wants R2 to cost nothing for now. R2 has **no spending cap**: Cloudflare's blocking spend limits cover Workers, Durable Objects and AI Gateway, not R2, and a bucket has no size limit setting. A budget alert only sends an email. So the API itself must stop uploads before the free tier runs out.

Free tier each month (Standard storage only): 10 GB stored, 1 million Class A requests (uploads), 10 million Class B requests (downloads), and downloads to the internet are always free.

| Guard                                                  | Where                            | Why                                                                                                           |
| ------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `FLAG_SYNC` stays off in production                    | `wrangler.jsonc`                 | Nothing can upload to `mado-media` until the owner turns it on.                                               |
| A limit for all users together: 8 GB                   | `/files/upload-urls`             | Leaves 2 GB of room under the 10 GB free tier. Over it, the route answers `507 storage-full`.                 |
| A limit per user: 2 GB                                 | `/files/upload-urls`             | One account can't fill the whole bucket.                                                                      |
| The signed `PUT` includes `content-length`             | `signUploads`                    | Without it, a client could ask for 1 MB and upload 5 GB. Check in a spike that R2 refuses a different length. |
| `R2_MAX_TOTAL_BYTES` and `R2_MAX_USER_BYTES` in `vars` | `wrangler.jsonc`, `readR2Config` | The owner can raise them without a code change once there is a paid plan.                                     |
| Buckets use Standard storage                           | already set                      | Infrequent Access is not in the free tier.                                                                    |

To count bytes, the server keeps a `stored_file (user_id, storage_key, size_bytes)` table. `/files/upload-urls` adds a row before signing, and the cron job removes rows with the R2 objects. The sums come from this table, so checking a limit needs no R2 request.

Add to the functions in section 4:

- `stored_file` table in `sync.model.ts`, in the same migration as `deleted_file`.
- `checkStorageLimits(tx, userId, files, config)` in `sync-file-store.ts`: sums `stored_file` for the user and for everyone, adds the new sizes, and refuses when either sum would pass its limit. A key that is already stored counts only its new size.
- Upload requests send `sizeBytes` too: `{ files: [{ key, mimeType, sizeBytes }] }`.
- On the web, `507 storage-full` stops the upload step, logs it, and pushes only the records whose files are already in R2. Settings shows it in step 4.

Tests to add in section 11: the route refuses an upload that would pass the user limit or the total, counts a re-upload of the same key once, and signs `content-length` with the given size.

## 10. Cloudflare setup

Done (2026-12-05): R2 is on, the buckets `mado-media` (production) and `mado-media-dev` (local dev) exist with Standard storage, and CORS is set from `apps/api/r2/cors-production.json` and `apps/api/r2/cors-dev.json`.

You do (needs your login, a payment method or a secret):

1. Manage Account → Billing → Billable Usage → add a budget alert at $1. It only emails you, but you hear about any cost on day one.
2. R2 → Manage API tokens → create a token with **Object Read & Write**, only for `mado-media` and `mado-media-dev`. Copy the Access Key ID and Secret Access Key.
3. Production secrets, from `apps/api`: `npx wrangler secret put R2_ACCESS_KEY_ID` and `npx wrangler secret put R2_SECRET_ACCESS_KEY`.
4. Local dev: add the same two keys, plus `R2_BUCKET=mado-media-dev`, to `apps/api/.env`.

I do when building: add `R2_ACCOUNT_ID`, `R2_BUCKET` and the two limits to `vars` in `wrangler.jsonc`, the cron trigger, and the names to `apps/api/.env.example`.

## 11. How to verify

- **API unit tests** (`sync-route.test.ts`): the file routes answer `401` without a session and `409` on an account mismatch, refuse keys with `/` or `..` and more than 100 keys, and sign paths under `users/<session user>/`.
- **Store tests** (`sync-store.test.ts`, PGlite): replacing a file, dropping a font face and a tombstone each add the old key to `deleted_file`. A key in use again leaves it.
- **Web unit tests** (`sync-actions.test.ts`, fake `SyncApi`):
  - a new source uploads its file before its record is pushed (D6);
  - a change whose file failed to upload is not pushed;
  - a compressed file (same key, new size) uploads again, and a pulled one downloads again;
  - a state from before this step uploads every existing file once;
  - a pulled source's file is written before the record; a `404` file still writes the record;
  - an edit that keeps the file (a rename) uploads nothing.
- **End to end** with `verify-mado-web` against `mado-media-dev`: add an image in one browser profile, load the app in a second profile signed in to the same account, and see the image. Then compress, replace and delete it, and check R2 with `npx wrangler r2 object get`.
- **Production**: turn on `FLAG_SYNC` only for the owner's test, add one image, open it on a phone.

## 12. Out of scope

- Streaming big downloads straight into OPFS. A 512 MB blob in memory is fine on a desktop browser for v1.
- Paid storage. Raising the limits waits for the paid plan.
- The desktop app (step 6) and running sync more than once per page load (step 4).
