import type { Collection } from '#/features/collections/collection.type';
import { getDesktopBridge } from '#/features/desktop/desktop-bridge';
import { isFlagOn } from '#/features/flags/flags';
import { hardDeleteSources } from '#/features/sources/source.actions';
import type { Source } from '#/features/sources/source.type';
import { openDatabase, STORES, toPromise } from '#/features/storage/database';
import { withLibraryLock } from '#/features/storage/library-lock';
import { getLibraryStore } from '#/features/storage/library-store';
import { getStorageAccount } from '#/features/storage/storage-account';

import type {
  SyncAnchor,
  SyncApi,
  SyncChange,
  SyncChangesPage,
  SyncFileUpload,
  SyncKind,
  SyncLocalRecord,
  SyncPlannedChange,
  SyncPushResult,
  SyncRecord,
  SyncRecordData,
  SyncSeenRecord,
  SyncSignedUrl,
  SyncState,
} from './sync.type';
import {
  downloadMissingFiles,
  keepReadyChanges,
  uploadMissingFiles,
} from './sync-files';

const SYNC_API = '/api/v1/sync';
const SYNC_ACCOUNT_HEADER = 'x-mado-account';
const SYNC_STATE_KEY = 'state';
// The API takes at most 500 changes and 4 MB per push. Stay well under both.
const MAX_PUSH_CHANGES = 100;
const MAX_PUSH_BYTES = 2 * 1024 * 1024;

// One entry per kind, so a new kind (projects, canvases) syncs by adding an entry.
const SYNC_KINDS = {
  collection: {
    // saveCount is counted on every read, so it is not part of the record.
    listData: async (): Promise<SyncRecordData[]> =>
      (await getLibraryStore().listCollections()).map(
        ({ saveCount: _saveCount, ...data }) => data,
      ),
    put: (data: SyncRecordData[]) =>
      getLibraryStore().putCollections(
        data.map((record) => ({ ...record, saveCount: 0 }) as Collection),
      ),
    remove: (ids: string[]) =>
      withLibraryLock(() => getLibraryStore().deleteCollections(ids)),
  },
  source: {
    listData: (): Promise<SyncRecordData[]> => getLibraryStore().listSources(),
    put: (data: SyncRecordData[]) =>
      getLibraryStore().putSources(data as Source[]),
    // Also deletes the files, and takes the library lock itself.
    remove: (ids: string[]) => hardDeleteSources(ids).then(() => undefined),
  },
} as const;

const SYNC_KIND_NAMES = Object.keys(SYNC_KINDS) as SyncKind[];

let running: Promise<boolean> | undefined;
let queued: Promise<boolean> | undefined;

/**
 * Starts a sync, or joins the one already running. Only one runs at a time,
 * across tabs too. Resolves true when records on this device changed.
 */
export function syncNow(api?: SyncApi): Promise<boolean> {
  running ??= runSyncAcrossTabs(api).finally(() => {
    running = undefined;
  });
  return running;
}

/**
 * Like syncNow, but when a run is already going, runs once more after it.
 * The running one may have listed local records before this edit was saved.
 */
export function syncAfterEdit(api?: SyncApi): Promise<boolean> {
  if (!running) return syncNow(api);
  queued ??= running
    .catch(() => false)
    .then(() => {
      queued = undefined;
      return syncNow(api);
    });
  return queued;
}

/** True until this device has pulled the account's library once, so an empty library here may not be the real one. */
export async function isFirstSync(): Promise<boolean> {
  return !(await readSyncState()).hasPulled;
}

/**
 * Pulls the server's changes, fetches files still missing here, uploads this
 * device's new files, then pushes its records. The server's copy wins (D1). Resolves true when records on this device changed, so the caller
 * knows to refresh its queries. Does nothing for guests or with the flag off.
 */
export async function runSync(api?: SyncApi): Promise<boolean> {
  const account = getStorageAccount();
  if (!canSync(account)) return false;
  const syncApi = api ?? createHttpSyncApi(account);

  const pulled = await pullChanges(syncApi, await readSyncState());
  const filled = await fillMissingFiles(syncApi, pulled.state);
  const uploaded = await uploadMissingFiles(syncApi, filled, saveSyncState);
  const pushed = await pushChanges(syncApi, uploaded);
  return pulled.changedLocally || pushed.changedLocally;
}

// *** runSyncAcrossTabs ***
// Tabs share one sync state. Two runs at once would save over each other's
// versions, and the next pull would then write old copies over newer edits.
function runSyncAcrossTabs(api?: SyncApi): Promise<boolean> {
  return navigator.locks.request(`mado-sync:${getStorageAccount()}`, () =>
    runSync(api),
  );
}

// *** canSync ***
// The desktop library folder syncs in a later step (see sync.spec.md).
function canSync(account: string | undefined): account is string {
  return (
    isFlagOn('sync') &&
    account !== undefined &&
    getDesktopBridge() === undefined
  );
}

// *** readSyncState ***
async function readSyncState(): Promise<SyncState> {
  const database = await openDatabase();
  const state = await toPromise<SyncState | undefined>(
    database
      .transaction(STORES.sync)
      .objectStore(STORES.sync)
      .get(SYNC_STATE_KEY),
  );
  // States saved before files synced have no `files`.
  return {
    cursor: state?.cursor ?? 0,
    records: state?.records ?? new Map(),
    files: state?.files ?? new Set(),
    hasPulled: state?.hasPulled ?? false,
  };
}

// *** pullChanges ***
// Saves after every page, so a later failure keeps what was already applied.
async function pullChanges(api: SyncApi, state: SyncState) {
  let current = state;
  let changedLocally = false;
  for (;;) {
    const page = await api.listChanges(current.cursor, toAnchor(current));
    if (page.reset) {
      current = await startOver();
      continue;
    }
    const applied = await applyServerRecords(api, page.records, current);
    current = {
      ...applied.state,
      cursor: page.cursor,
      hasPulled: current.hasPulled || !page.more,
    };
    changedLocally ||= applied.changedLocally;
    await saveSyncState(current);
    if (!page.more) return { state: current, changedLocally };
  }
}

// *** toAnchor ***
// Its own pushes count too: a restore can lose them even when it keeps every
// version this device pulled.
function toAnchor(state: SyncState): SyncAnchor | null {
  return [...state.records].reduce<SyncAnchor | null>(
    (newest, [id, { version }]) =>
      !newest || version > newest.version ? { id, version } : newest,
    null,
  );
}

// *** startOver ***
// The server lost versions this device saw (D24). Forgetting them all pulls
// everything again, pushes back what the server lost, and uploads every file,
// because the server's file list went back too.
async function startOver(): Promise<SyncState> {
  const fresh: SyncState = {
    cursor: 0,
    records: new Map(),
    files: new Set(),
    hasPulled: false,
  };
  await saveSyncState(fresh);
  return fresh;
}

// *** applyServerRecords ***
// Writes the server's copies over local ones and records what this device now
// knows. A version this device already knows is skipped: it is this device's
// own push coming back, and writing it again would undo edits made since.
// Files come first, so a card never shows a missing file.
async function applyServerRecords(
  api: SyncApi,
  records: SyncRecord[],
  state: SyncState,
) {
  const fresh = records.filter(
    (record) => record.version > (state.records.get(record.id)?.version ?? 0),
  );
  const live = fresh.filter((record) => record.data !== null);
  const gone = fresh.filter((record) => record.data === null);
  const downloaded = await downloadMissingFiles(
    api,
    live
      .filter((record) => record.kind === 'source')
      .map((record) => record.data as SyncRecordData),
  );

  await withLibraryLock(async () => {
    for (const kind of SYNC_KIND_NAMES) {
      const data = live
        .filter((record) => record.kind === kind)
        .map((record) => record.data as SyncRecordData);
      if (data.length > 0) await SYNC_KINDS[kind].put(data);
    }
  });
  for (const kind of SYNC_KIND_NAMES) {
    const ids = gone
      .filter((record) => record.kind === kind)
      .map((record) => record.id);
    if (ids.length > 0) await SYNC_KINDS[kind].remove(ids);
  }

  const seen = await Promise.all(
    live.map(async (record): Promise<[string, SyncSeenRecord]> => [
      record.id,
      {
        kind: record.kind,
        version: record.version,
        hash: await hashData(record.data as SyncRecordData),
      },
    ]),
  );
  const kept = forgetRecords(
    state,
    gone.map((record) => record.id),
  );
  return {
    state: {
      ...kept,
      records: new Map([...kept.records, ...seen]),
      files: new Set([...kept.files, ...downloaded]),
    },
    changedLocally: fresh.length > 0,
  };
}

// *** fillMissingFiles ***
// Pulls only bring files for new versions. A file that reached the cloud after
// its record, or one skipped before, needs this pass over every local source.
async function fillMissingFiles(
  api: SyncApi,
  state: SyncState,
): Promise<SyncState> {
  const sources = await getLibraryStore().listSources();
  const downloaded = await downloadMissingFiles(api, sources);
  if (downloaded.length === 0) return state;
  const next = { ...state, files: new Set([...state.files, ...downloaded]) };
  await saveSyncState(next);
  return next;
}

// *** hashData ***
// Keys are sorted first, so the same record always gives the same hash.
async function hashData(data: SyncRecordData): Promise<string> {
  const json = JSON.stringify(data, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : value,
  );
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(json),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

// *** forgetRecords ***
function forgetRecords(state: SyncState, ids: string[]): SyncState {
  const forget = new Set(ids);
  return {
    ...state,
    records: new Map([...state.records].filter(([id]) => !forget.has(id))),
  };
}

// *** saveSyncState ***
async function saveSyncState(state: SyncState): Promise<void> {
  const database = await openDatabase();
  await toPromise(
    database
      .transaction(STORES.sync, 'readwrite')
      .objectStore(STORES.sync)
      .put(state, SYNC_STATE_KEY),
  );
}

// *** pushChanges ***
// No lock while waiting on the network, so a slow push never blocks an edit (D9).
// Saves after every batch. Otherwise a later failed batch would drop the
// versions of earlier ones, and the next pull would write them over newer edits.
// A change whose file is not in R2 yet waits for the next run (D6).
async function pushChanges(api: SyncApi, state: SyncState) {
  const changes = await keepReadyChanges(
    planPush(await listLocalRecords(), state),
    state,
  );
  let current = state;
  let changedLocally = false;
  for (const batch of toBatches(changes)) {
    const results = await api.push(batch.map(toWireChange));
    const rejected = results.filter((result) => result.status === 'rejected');
    // No server record means the server lost it, so forgetting it makes the
    // next run push it as new.
    const lost = rejected.flatMap((result) =>
      result.record === null ? [result.id] : [],
    );
    const serverCopies = rejected.flatMap((result) =>
      result.record === null ? [] : [result.record],
    );
    const applied = await applyServerRecords(
      api,
      serverCopies,
      forgetRecords(rememberAccepted(current, batch, results), lost),
    );
    current = applied.state;
    changedLocally ||= applied.changedLocally;
    await saveSyncState(current);
  }
  return { state: current, changedLocally };
}

// *** listLocalRecords ***
async function listLocalRecords(): Promise<SyncLocalRecord[]> {
  const groups = await Promise.all(
    SYNC_KIND_NAMES.map(async (kind) =>
      (await SYNC_KINDS[kind].listData()).map((data) => ({ kind, data })),
    ),
  );
  return Promise.all(
    groups.flat().map(async ({ kind, data }) => ({
      id: data.id as string,
      kind,
      data,
      hash: await hashData(data),
    })),
  );
}

// *** planPush ***
// New and changed records, plus a tombstone for each synced record gone from this device.
function planPush(
  local: SyncLocalRecord[],
  state: SyncState,
): SyncPlannedChange[] {
  const localIds = new Set(local.map((record) => record.id));
  const edits = local
    .filter((record) => state.records.get(record.id)?.hash !== record.hash)
    .map((record) => ({
      id: record.id,
      kind: record.kind,
      baseVersion: state.records.get(record.id)?.version ?? null,
      data: record.data,
      hash: record.hash,
    }));
  const tombstones = [...state.records]
    .filter(([id]) => !localIds.has(id))
    .map(([id, seen]) => ({
      id,
      kind: seen.kind,
      baseVersion: seen.version,
      data: null,
      hash: null,
    }));
  return [...edits, ...tombstones];
}

// *** toBatches ***
function toBatches(changes: SyncPlannedChange[]): SyncPlannedChange[][] {
  const encoder = new TextEncoder();
  return changes.reduce<{ batches: SyncPlannedChange[][]; bytes: number }>(
    ({ batches, bytes }, change) => {
      const size = encoder.encode(JSON.stringify(toWireChange(change))).length;
      const last = batches.at(-1);
      const fits =
        last !== undefined &&
        last.length < MAX_PUSH_CHANGES &&
        bytes + size <= MAX_PUSH_BYTES;
      return fits
        ? {
            batches: [...batches.slice(0, -1), [...last, change]],
            bytes: bytes + size,
          }
        : { batches: [...batches, [change]], bytes: size };
    },
    { batches: [], bytes: 0 },
  ).batches;
}

// *** toWireChange ***
function toWireChange({
  hash: _hash,
  ...change
}: SyncPlannedChange): SyncChange {
  return change;
}

// *** rememberAccepted ***
function rememberAccepted(
  state: SyncState,
  batch: SyncPlannedChange[],
  results: SyncPushResult[],
): SyncState {
  const accepted = new Map(
    results.flatMap((result) =>
      result.status === 'accepted' ? [[result.id, result.version]] : [],
    ),
  );
  const updates = batch.flatMap((change): [string, SyncSeenRecord][] => {
    const version = accepted.get(change.id);
    if (version === undefined || change.hash === null) return [];
    return [[change.id, { kind: change.kind, version, hash: change.hash }]];
  });
  // An accepted tombstone leaves the server with nothing to track.
  const deleted = batch
    .filter((change) => change.hash === null && accepted.has(change.id))
    .map((change) => change.id);
  const kept = forgetRecords(state, deleted);
  return { ...kept, records: new Map([...kept.records, ...updates]) };
}

// *** createHttpSyncApi ***
// Same origin, so the session cookie goes along (Vite proxies /api in development).
// Another tab can sign in as someone else and swap the cookie mid-run. The
// account header makes the server refuse then, instead of mixing two libraries.
function createHttpSyncApi(account: string): SyncApi {
  const headers = { [SYNC_ACCOUNT_HEADER]: account };
  return {
    listChanges: (since, anchor) =>
      requestSync<SyncChangesPage>(toChangesUrl(since, anchor), { headers }),
    push: async (changes) =>
      (
        await requestSync<{ results: SyncPushResult[] }>(`${SYNC_API}/push`, {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ changes }),
        })
      ).results,
    signUploads: (files) => requestUploadUrls(headers, files),
    signDownloads: async (keys) =>
      (
        await requestSync<{ urls: SyncSignedUrl[] }>(
          `${SYNC_API}/files/download-urls`,
          {
            method: 'POST',
            headers: { ...headers, 'content-type': 'application/json' },
            body: JSON.stringify({ keys }),
          },
        )
      ).urls,
    // R2 is another origin, and the signed URL is the only credential it needs.
    uploadFile: async (url, file) => {
      const response = await fetch(url, { method: 'PUT', body: file });
      if (!response.ok) {
        throw new Error(`File upload failed with ${response.status}`);
      }
    },
    downloadFile: async (url) => {
      const response = await fetch(url);
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`File download failed with ${response.status}`);
      }
      return response.blob();
    },
  };
}

// *** toChangesUrl ***
function toChangesUrl(since: number, anchor: SyncAnchor | null): string {
  const query = new URLSearchParams({ since: String(since) });
  if (anchor) {
    query.set('anchor', anchor.id);
    query.set('anchorVersion', String(anchor.version));
  }
  return `${SYNC_API}/changes?${query}`;
}

// *** requestSync ***
async function requestSync<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...init });
  if (!response.ok) {
    throw new Error(`Sync request failed with ${response.status}: ${url}`);
  }
  return (await response.json()) as T;
}

// *** requestUploadUrls ***
// The API answers 507 when the files would pass a cloud storage limit.
async function requestUploadUrls(
  headers: Record<string, string>,
  files: SyncFileUpload[],
): Promise<SyncSignedUrl[] | 'storage-full'> {
  const url = `${SYNC_API}/files/upload-urls`;
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ files }),
  });
  if (response.status === 507) return 'storage-full';
  if (!response.ok) {
    throw new Error(`Sync request failed with ${response.status}: ${url}`);
  }
  return ((await response.json()) as { urls: SyncSignedUrl[] }).urls;
}

export { planPush };
