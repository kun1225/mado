import { beforeEach, describe, expect, it } from 'vitest';

import type { Source } from '#/features/sources/source.type';
import { getLibraryStore } from '#/features/storage/library-store';
import { setStorageAccount } from '#/features/storage/storage-account';

import { listUnreviewedSources, pickRandomSource } from './review';
import { keepSource, restartReview } from './review.actions';

let account = 0;

beforeEach(() => {
  account += 1;
  setStorageAccount(`review-actions-${account}`);
});

describe('keepSource', () => {
  it('marks the source as reviewed and changes nothing else', async () => {
    const source = makeSource('a');
    await getLibraryStore().putSources([source]);

    await keepSource('a');

    const saved = await getLibraryStore().getSource('a');
    expect(saved).toEqual({ ...source, reviewedAt: expect.any(String) });
  });

  it('fails for a source that is gone', async () => {
    await expect(keepSource('gone')).rejects.toThrow('Source not found');
  });
});

describe('restartReview', () => {
  it('makes every source wait for a review again, the trash too', async () => {
    const reviewedAt = '2026-12-01T00:00:00.000Z';
    await getLibraryStore().putSources([
      makeSource('kept', { reviewedAt }),
      makeSource('trashed', { reviewedAt, deletedAt: reviewedAt }),
      makeSource('new'),
    ]);

    await restartReview();

    const sources = await getLibraryStore().listSources();
    expect(listUnreviewedSources(sources)).toHaveLength(3);
  });
});

describe('pickRandomSource', () => {
  const sources = [makeSource('a'), makeSource('b'), makeSource('c')];

  it('can pick the first and the last source', () => {
    expect(pickRandomSource(sources, () => 0)?.id).toBe('a');
    expect(pickRandomSource(sources, () => 0.999)?.id).toBe('c');
  });

  it('picks nothing from an empty list', () => {
    expect(pickRandomSource([])).toBeUndefined();
  });
});

// *** makeSource ***
function makeSource(id: string, fields: Partial<Source> = {}): Source {
  return {
    id,
    name: id,
    url: null,
    note: null,
    tags: [],
    collectionIds: [],
    kind: 'text',
    text: { body: id, format: 'plain', fileName: `${id}.txt` },
    fileName: '',
    mimeType: '',
    sizeBytes: 0,
    width: null,
    height: null,
    durationSeconds: null,
    storageKey: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...fields,
  };
}
