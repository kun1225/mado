import type { Source } from '#/features/sources/source.type';
import { readMediaFile, writeMediaFile } from '#/features/sources/source-media';
import { getLibraryStore } from '#/features/storage/library-store';

import type {
  SyncApi,
  SyncChange,
  SyncFile,
  SyncRecordData,
  SyncState,
} from './sync.type';

// The API signs at most 100 files per request.
const MAX_FILES_PER_REQUEST = 100;
const PARALLEL_TRANSFERS = 4;

/**
 * Uploads every file on this device that R2 does not have yet, including
 * files of records synced before files did.
 */
export async function uploadMissingFiles(
  api: SyncApi,
  state: SyncState,
  saveState: (state: SyncState) => Promise<void>,
): Promise<SyncState> {
  const sources = await getLibraryStore().listSources();
  const wanted = uniqueFiles(sources.flatMap(toSourceFiles)).filter(
    (file) => !state.files.has(toFileMarker(file)),
  );
  const local = await findLocalFiles(wanted);
  // R2 refuses a size other than the signed one. Only an older version, which
  // compressed files in place, leaves a file and its record apart like this.
  const ready = local.filter(({ file, body }) => body.size === file.sizeBytes);
  logRewrittenFiles(
    local.filter(({ file, body }) => body.size !== file.sizeBytes),
  );
  let current = state;

  for (const group of toChunks(ready, MAX_FILES_PER_REQUEST)) {
    const urls = await api.signUploads(
      group.map(({ file }) => ({ key: file.key, sizeBytes: file.sizeBytes })),
    );
    if (urls === 'storage-full') {
      console.error('Sync stopped uploading files: cloud storage is full.');
      break;
    }
    const urlByKey = new Map(urls.map(({ key, url }) => [key, url]));
    await mapWithLimit(group, ({ file, body }) =>
      api.uploadFile(
        urlByKey.get(file.key) ?? '',
        body.slice(0, body.size, file.mimeType),
      ),
    );
    const markers = group.map(({ file }) => toFileMarker(file));
    current = { ...current, files: new Set([...current.files, ...markers]) };
    await saveState(current);
  }
  return current;
}

/**
 * Writes each file of these sources that is missing on this device, or has
 * another size, and resolves the markers it wrote. The cloud only offers files
 * an upload was signed for, so a file it never got is skipped quietly and is
 * tried again next run. One lost file never blocks sync.
 */
export async function downloadMissingFiles(
  api: SyncApi,
  records: SyncRecordData[],
): Promise<string[]> {
  const files = uniqueFiles(records.flatMap(toSourceFiles));
  const local = new Set(
    (await findLocalFiles(files))
      .filter(({ file, body }) => body.size === file.sizeBytes)
      .map(({ file }) => toFileMarker(file)),
  );
  const missing = files.filter((file) => !local.has(toFileMarker(file)));
  let downloaded: string[] = [];

  for (const group of toChunks(missing, MAX_FILES_PER_REQUEST)) {
    const urls = await api.signDownloads(group.map((file) => file.key));
    const urlByKey = new Map(urls.map(({ key, url }) => [key, url]));
    const offered = group.filter((file) => urlByKey.has(file.key));
    const results = await mapWithLimit(offered, (file) =>
      downloadFile(api, urlByKey.get(file.key) ?? '', file),
    );
    downloaded = [
      ...downloaded,
      ...offered.filter((_, index) => results[index]).map(toFileMarker),
    ];
  }
  return downloaded;
}

/**
 * Keeps the changes whose files are all in R2, or not on this device at all
 * (D6). It checks right before the push, so a file added or compressed while
 * files were uploading makes its record wait for the next run.
 */
export async function keepReadyChanges<TChange extends SyncChange>(
  changes: TChange[],
  state: SyncState,
): Promise<TChange[]> {
  const ready = await Promise.all(
    changes.map((change) => isReady(change, state)),
  );
  return changes.filter((_, index) => ready[index]);
}

// *** isReady ***
async function isReady(change: SyncChange, state: SyncState): Promise<boolean> {
  if (change.kind !== 'source' || change.data === null) return true;
  const notInCloud = toSourceFiles(change.data).filter(
    (file) => !state.files.has(toFileMarker(file)),
  );
  return (await findLocalFiles(notInCloud)).length === 0;
}

// *** toSourceFiles ***
// A source keeps its main file or thumbnail in `storageKey`, and a font one file per style.
function toSourceFiles(data: SyncRecordData): SyncFile[] {
  const source = data as Partial<Source>;
  const main = source.storageKey
    ? [
        {
          key: source.storageKey,
          sizeBytes: source.sizeBytes ?? 0,
          mimeType: source.mimeType ?? '',
        },
      ]
    : [];
  const faces = (source.font?.faces ?? []).map((face) => ({
    key: face.storageKey,
    sizeBytes: face.sizeBytes,
    mimeType: face.mimeType,
  }));
  return [...main, ...faces].filter((file) => file.sizeBytes > 0);
}

// *** toFileMarker ***
// The size is part of it, because older versions compressed a file under the same key.
function toFileMarker(file: SyncFile): string {
  return `${file.key}:${file.sizeBytes}`;
}

// *** uniqueFiles ***
function uniqueFiles(files: SyncFile[]): SyncFile[] {
  return [...new Map(files.map((file) => [toFileMarker(file), file])).values()];
}

// *** findLocalFiles ***
async function findLocalFiles(files: SyncFile[]) {
  const found = await Promise.all(
    files.map(async (file) => ({
      file,
      body: await readMediaFile(file.key).catch(() => null),
    })),
  );
  return found.filter(
    (entry): entry is { file: SyncFile; body: File } => entry.body !== null,
  );
}

// *** toChunks ***
function toChunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

// *** mapWithLimit ***
// A few at a time, so a big library doesn't open hundreds of requests at once.
async function mapWithLimit<T, TResult>(
  items: T[],
  task: (item: T) => Promise<TResult>,
): Promise<TResult[]> {
  let results: TResult[] = [];
  for (const batch of toChunks(items, PARALLEL_TRANSFERS)) {
    results = [...results, ...(await Promise.all(batch.map(task)))];
  }
  return results;
}

// *** downloadFile ***
// A size other than the record's means the cloud still holds older bytes (an
// older version's in-place compression not uploaded yet). Writing them would
// hide the gap, so it waits.
async function downloadFile(
  api: SyncApi,
  url: string,
  file: SyncFile,
): Promise<boolean> {
  const body = await api.downloadFile(url);
  if (!body || body.size !== file.sizeBytes) {
    console.warn(`Sync file not ready in the cloud yet: ${file.key}`);
    return false;
  }
  await writeMediaFile(
    file.key,
    new File([body], file.key, { type: file.mimeType }),
  );
  return true;
}

// *** logRewrittenFiles ***
// A file that stays this way holds its record back, so it should be visible.
function logRewrittenFiles(files: { file: SyncFile; body: File }[]) {
  for (const { file, body } of files) {
    console.warn(
      `Sync waits for ${file.key}: the file is ${body.size} bytes, its record says ${file.sizeBytes}.`,
    );
  }
}
