import type { Source } from '#/features/sources/source.type';
import { withLibraryLock } from '#/features/storage/library-lock';
import { getLibraryStore } from '#/features/storage/library-store';

/** `updatedAt` stays the same, because keeping a source does not edit it. */
export async function keepSource(id: string): Promise<void> {
  await withLibraryLock(async () => {
    const store = getLibraryStore();
    const source = await store.getSource(id);
    if (!source) throw new Error(`Source not found: ${id}`);

    await store.putSources([
      { ...source, reviewedAt: new Date().toISOString() },
    ]);
  });
}

// *** restartReview ***
/** Includes the trash, so a source put back later is reviewed again too. */
export async function restartReview(): Promise<void> {
  await withLibraryLock(async () => {
    const store = getLibraryStore();
    const sources = await store.listSources();

    await store.putSources(
      sources.filter((source) => source.reviewedAt).map(withoutReview),
    );
  });
}

// *** withoutReview ***
function withoutReview(source: Source): Source {
  const { reviewedAt: _reviewedAt, ...rest } = source;
  return rest;
}
