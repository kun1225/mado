import type { Collection } from '#/features/collections/collection.type';
import { getDesktopBridge } from '#/features/desktop/desktop-bridge';
import { toStorageKeys } from '#/features/sources/source.actions';
import { readGuestMediaFile } from '#/features/sources/source-media';
import { withLibraryLock } from '#/features/storage/library-lock';
import { getLibraryStore } from '#/features/storage/library-store';
import { guestLibraryStore } from '#/features/storage/library-store-indexeddb';

import type {
  GuestLibraryMoveResult,
  GuestLibrarySummary,
} from './guest-library.type';
import { isQuotaError, saveSourceWithFiles } from './import.actions';
import type { ImportMediaFile, ImportProgress } from './import.type';

const MOVE_LOCK_NAME = 'mado-guest-library-move';

/**
 * Copies the guest library into the open account. Records and files keep their
 * ids and keys, so running it again skips what is already there, and writes
 * over a file that a closed tab left behind.
 *
 * One move at a time, across tabs too: a second one would fail to add a record
 * and then clean up the file the first one just saved under the same key.
 */
export function moveGuestLibrary(
  onProgress: (progress: ImportProgress) => void,
): Promise<GuestLibraryMoveResult> {
  return navigator.locks.request(MOVE_LOCK_NAME, () =>
    copyGuestLibrary(onProgress),
  );
}

/** Null when there is nothing to copy. The desktop app has one library folder and no accounts. */
export async function readGuestLibrarySummary(): Promise<GuestLibrarySummary | null> {
  if (getDesktopBridge()) return null;

  const [collections, sources] = await Promise.all([
    guestLibraryStore.listCollections(),
    guestLibraryStore.listSources(),
  ]);
  const summary = {
    sourceCount: sources.length,
    collectionCount: countLive(collections),
  };
  return summary.sourceCount + summary.collectionCount > 0 ? summary : null;
}

// *** copyGuestLibrary ***
async function copyGuestLibrary(
  onProgress: (progress: ImportProgress) => void,
): Promise<GuestLibraryMoveResult> {
  // First, so every source's collections exist when it shows up.
  const { collectionCount, deletedIds } = await copyCollections();
  const guestSources = await guestLibraryStore.listSources();
  const existingIds = new Set(
    (await getLibraryStore().listSources()).map(({ id }) => id),
  );
  const newIds = guestSources
    .map(({ id }) => id)
    .filter((id) => !existingIds.has(id));

  let sourceCount = 0;
  let failedCount = 0;
  let missingFileCount = 0;
  for (const [index, id] of newIds.entries()) {
    try {
      missingFileCount += await copySource(id, deletedIds);
      sourceCount += 1;
    } catch (error) {
      // Every later source would fail the same way.
      if (isQuotaError(error)) throw error;
      console.error('Failed to copy a guest source', error);
      failedCount += 1;
    }
    onProgress({ done: index + 1, total: newIds.length });
  }

  return {
    sourceCount,
    collectionCount,
    existingCount: guestSources.length - newIds.length,
    failedCount,
    missingFileCount,
  };
}

// *** copyCollections ***
// Locked, because sync may write the same collection between the check and the put.
// Deleted ones are copied too: they finish a guest delete that was cut short.
async function copyCollections() {
  const guestCollections = await guestLibraryStore.listCollections();

  return withLibraryLock(async () => {
    const existing = await getLibraryStore().listCollections();
    const existingIds = new Set(existing.map(({ id }) => id));
    // A link to a collection deleted in the account would send the copy to the trash.
    const deletedIds = new Set(
      existing.filter(({ deletedAt }) => deletedAt).map(({ id }) => id),
    );
    const added = guestCollections
      .filter(({ id }) => !existingIds.has(id))
      .map((collection) =>
        collection.parentId && deletedIds.has(collection.parentId)
          ? { ...collection, parentId: null }
          : collection,
      );

    await getLibraryStore().putCollections(added);
    return { collectionCount: countLive(added), deletedIds };
  });
}

// *** copySource ***
// Resolves how many of its files the guest library had lost.
async function copySource(
  id: string,
  deletedCollectionIds: ReadonlySet<string>,
): Promise<number> {
  // Read again: a guest tab may have compressed the file under a new key since the list was read.
  const source = await guestLibraryStore.getSource(id);
  if (!source) throw new Error(`Guest source not found: ${id}`);

  const files = await Promise.all(toStorageKeys(source).map(readGuestFile));
  const found = files.filter((file) => file !== null);

  await saveSourceWithFiles(
    {
      ...source,
      collectionIds: source.collectionIds.filter(
        (collectionId) => !deletedCollectionIds.has(collectionId),
      ),
    },
    found,
  );
  return files.length - found.length;
}

// *** readGuestFile ***
// A lost file is null, because its note, link and tags are still worth keeping.
// Any other error fails the source, so the next run can try it again.
async function readGuestFile(key: string): Promise<ImportMediaFile | null> {
  try {
    return { key, file: await readGuestMediaFile(key) };
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') return null;
    throw error;
  }
}

// *** countLive ***
function countLive(collections: Collection[]): number {
  return collections.filter(({ deletedAt }) => !deletedAt).length;
}
