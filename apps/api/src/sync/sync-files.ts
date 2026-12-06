import type { SyncDatabase, SyncFiles } from './sync.type.js';
import { createSyncFileStore } from './sync-file-store.js';
import { createR2Bucket, readR2Config, toObjectKey } from './sync-r2.js';

const UNUSED_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
// The Workers Free plan allows 50 outgoing requests per run, and each delete is
// one. The cron runs hourly, so this clears about 960 files a day.
const CLEANUP_BATCH = 40;

/** Everything file sync needs. Throws when an R2 setting is missing. */
export function createSyncFiles(database: SyncDatabase): SyncFiles {
  const config = readR2Config();
  return {
    fileStore: createSyncFileStore(database),
    bucket: createR2Bucket(config),
    limits: config.limits,
  };
}

/**
 * For the Worker: a missing R2 setting turns file sync off and logs why,
 * instead of failing every request, auth included.
 */
export function createSyncFilesOrLog(
  database: SyncDatabase,
): SyncFiles | undefined {
  try {
    return createSyncFiles(database);
  } catch (error) {
    console.error('File sync is off:', error);
    return undefined;
  }
}

/**
 * Deletes files no record has used for 30 days. A wrong delete can be undone
 * until then. A file R2 fails to delete stays counted, so the next run retries it.
 */
export async function cleanUpUnusedFiles(
  { fileStore, bucket }: SyncFiles,
  now = new Date(),
): Promise<void> {
  const cutoff = new Date(now.getTime() - UNUSED_DAYS * DAY_MS);
  const unused = await fileStore.listUnused(cutoff, CLEANUP_BATCH);
  const results = await Promise.allSettled(
    unused.map((file) =>
      bucket.deleteObject(toObjectKey(file.userId, file.storageKey)),
    ),
  );
  const deleted = unused.filter(
    (_, index) => results[index]?.status === 'fulfilled',
  );
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error(
        `Failed to delete unused file ${unused[index]?.storageKey}:`,
        result.reason,
      );
    }
  });
  await fileStore.forget(deleted, cutoff);
}
