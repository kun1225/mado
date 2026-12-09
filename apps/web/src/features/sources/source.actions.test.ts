import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Source } from './source.type';

let compressSource: typeof import('./source.actions').compressSource;
let compressMedia: typeof import('./source-media').compressMedia;
let readMediaFile: typeof import('./source-media').readMediaFile;
let writeMediaFile: typeof import('./source-media').writeMediaFile;
let fetchSitePreview: typeof import('./source-media').fetchSitePreview;
let fetchSiteImage: typeof import('./source-media').fetchSiteImage;
let downloadSiteVideo: typeof import('./source-media').downloadSiteVideo;
let createWebsiteSource: typeof import('./source.actions').createWebsiteSource;
let countSourcesByCollection: typeof import('./source.actions').countSourcesByCollection;
let deleteSource: typeof import('./source.actions').deleteSource;
let deleteSources: typeof import('./source.actions').deleteSources;
let fetchAllSources: typeof import('./source.actions').fetchAllSources;
let fetchDeletedSources: typeof import('./source.actions').fetchDeletedSources;
let fetchSourcesByCollection: typeof import('./source.actions').fetchSourcesByCollection;
let hardDeleteSources: typeof import('./source.actions').hardDeleteSources;
let restoreSources: typeof import('./source.actions').restoreSources;
let replaceSourceFile: typeof import('./source.actions').replaceSourceFile;
let updateSource: typeof import('./source.actions').updateSource;
let changeTagGroup: typeof import('./source.actions').changeTagGroup;
let saveSourcePalette: typeof import('./source.actions').saveSourcePalette;
let updateSourceSchema: typeof import('./source.type').updateSourceSchema;
let deleteMediaFile: typeof import('./source-media').deleteMediaFile;
let openDatabase: typeof import('#/features/storage/database').openDatabase;
let newSourceSchema: typeof import('./source.type').newSourceSchema;
let sourceKindSchema: typeof import('./source.type').sourceKindSchema;
let createSources: typeof import('./source.actions').createSources;
let updateSourceText: typeof import('./source.actions').updateSourceText;

const SITE_ID = '7d3f2a10-5b8c-4e2d-9a61-0c4b8e2f1a37';
const COLLECTION_ID = '11111111-1111-4111-8111-111111111111';

// OPFS does not exist in the test environment, so the media side is stubbed and
// asserted through the spy.
vi.mock('./source-media', () => ({
  isMediaStorageSupported: false,
  compressMedia: vi.fn((file: File) => Promise.resolve(file)),
  deleteMediaFile: vi.fn(() => Promise.resolve()),
  readMediaFile: vi.fn(),
  writeMediaFile: vi.fn(() => Promise.resolve()),
  fetchSitePreview: vi.fn(),
  fetchSiteImage: vi.fn(),
  downloadSiteVideo: vi.fn(),
}));

function buildSource(overrides: Partial<Source> & { id: string }): Source {
  return {
    name: 'shot',
    url: null,
    note: null,
    tags: [],
    collectionIds: [COLLECTION_ID],
    kind: 'image',
    fileName: 'shot.png',
    mimeType: 'image/png',
    sizeBytes: 1024,
    width: 800,
    height: 600,
    durationSeconds: null,
    storageKey: overrides.id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

async function seedSources(sources: Source[]) {
  const database = await openDatabase();
  const transaction = database.transaction('sources', 'readwrite');
  const store = transaction.objectStore('sources');

  for (const source of sources) store.put(source);

  await new Promise((resolve) => {
    transaction.oncomplete = resolve;
  });
}

async function seedCollections(
  collections: { id: string; parentId: string | null }[],
) {
  const database = await openDatabase();
  const transaction = database.transaction('collections', 'readwrite');
  const store = transaction.objectStore('collections');

  for (const collection of collections) {
    store.put({
      ...collection,
      name: 'folder',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
  }

  await new Promise((resolve) => {
    transaction.oncomplete = resolve;
  });
}

beforeEach(async () => {
  vi.resetModules();
  indexedDB = new IDBFactory();

  ({
    compressSource,
    createSources,
    createWebsiteSource,
    countSourcesByCollection,
    deleteSource,
    deleteSources,
    fetchAllSources,
    fetchDeletedSources,
    fetchSourcesByCollection,
    hardDeleteSources,
    changeTagGroup,
    saveSourcePalette,
    replaceSourceFile,
    restoreSources,
    updateSource,
    updateSourceText,
  } = await import('./source.actions'));
  ({
    compressMedia,
    deleteMediaFile,
    downloadSiteVideo,
    fetchSitePreview,
    fetchSiteImage,
    readMediaFile,
    writeMediaFile,
  } = await import('./source-media'));
  ({ openDatabase } = await import('#/features/storage/database'));
  ({ newSourceSchema, sourceKindSchema, updateSourceSchema } =
    await import('./source.type'));
});

describe('newSourceSchema', () => {
  it('rejects an empty file', () => {
    const file = new File([], 'empty.png', { type: 'image/png' });

    expect(() =>
      newSourceSchema.parse({ collectionId: COLLECTION_ID, file }),
    ).toThrow('File is empty');
  });

  it('accepts a normal image file', () => {
    const file = new File(['bytes'], 'shot.png', { type: 'image/png' });

    expect(() =>
      newSourceSchema.parse({ collectionId: COLLECTION_ID, file }),
    ).not.toThrow();
  });

  it('accepts a null collectionId for library-level sources', () => {
    const file = new File(['bytes'], 'shot.png', { type: 'image/png' });

    expect(() =>
      newSourceSchema.parse({ collectionId: null, file }),
    ).not.toThrow();
  });
});

describe('sourceKindSchema', () => {
  it.each([
    ['image/png', 'image'],
    ['video/mp4', 'video'],
  ])('maps %s to %s', (mimeType, kind) => {
    expect(sourceKindSchema.parse(mimeType.split('/')[0])).toBe(kind);
  });

  it('rejects other file types', () => {
    expect(() => sourceKindSchema.parse('application')).toThrow(
      'Only images, videos, text and font files are supported',
    );
  });
});

describe('createSources', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1280;
        naturalHeight = 960;
        onload: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves successful sources when another file fails', async () => {
    vi.mocked(writeMediaFile).mockImplementation(async (_key, file) => {
      if (file.name === 'failed.png') throw new Error('Storage is full.');
    });

    const result = await createSources([
      {
        collectionId: COLLECTION_ID,
        file: new File(['failed'], 'failed.png', { type: 'image/png' }),
      },
      {
        collectionId: COLLECTION_ID,
        file: new File(['saved'], 'saved.png', { type: 'image/png' }),
      },
    ]);

    expect(result).toMatchObject({
      error: { message: 'Storage is full.' },
      sources: [{ fileName: 'saved.png' }],
    });
  });
});

describe('createSources with text files', () => {
  beforeEach(() => {
    vi.mocked(writeMediaFile).mockReset();
    vi.mocked(writeMediaFile).mockResolvedValue(undefined);
  });

  it('keeps the text in the record and writes no file', async () => {
    const file = new File(['# Brief\n\nWarm 😀'], 'brief.md', { type: '' });

    const { sources, error } = await createSources([
      { collectionId: COLLECTION_ID, file },
    ]);

    expect(error).toBeUndefined();
    expect(sources[0]).toMatchObject({
      name: 'brief',
      kind: 'text',
      text: {
        body: '# Brief\n\nWarm 😀',
        format: 'markdown',
        fileName: 'brief.md',
      },
      storageKey: null,
      fileName: '',
      mimeType: '',
      sizeBytes: 0,
      width: null,
      height: null,
    });
    expect(writeMediaFile).not.toHaveBeenCalled();
    expect(await fetchAllSources()).toEqual(sources);
  });

  it('rejects a text file over the text limit', async () => {
    const file = new File(['a'.repeat(1024 * 1024 + 1)], 'big.txt', {
      type: 'text/plain',
    });

    const { error } = await createSources([{ collectionId: null, file }]);

    expect(error).toMatchObject({
      issues: [{ message: 'Text files must be smaller than 1MB' }],
    });
  });

  it.each([
    ['page.html', 'text/html'],
    ['table.csv', 'text/csv'],
  ])('rejects %s', async (name, type) => {
    const file = new File(['<p>x</p>'], name, { type });

    const { error } = await createSources([{ collectionId: null, file }]);

    expect(error).toMatchObject({
      issues: [
        { message: 'Only images, videos, text and font files are supported' },
      ],
    });
  });

  it('rejects a text file with only spaces', async () => {
    const file = new File(['  \n'], 'blank.txt', { type: 'text/plain' });

    const { error } = await createSources([{ collectionId: null, file }]);

    expect(error).toMatchObject({ issues: [{ message: 'Text is empty' }] });
  });
});

describe('updateSourceText', () => {
  const text = { body: 'old', format: 'markdown' as const, fileName: 'a.md' };

  it('changes only the body and bumps updatedAt', async () => {
    await seedSources([
      buildSource({ id: 't', kind: 'text', text, note: 'kept' }),
    ]);

    const result = await updateSourceText('t', 'new body');

    expect(result).toMatchObject({
      note: 'kept',
      storageKey: 't',
      text: { ...text, body: 'new body' },
    });
    expect(result.updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
    expect((await fetchAllSources())[0]).toEqual(result);
  });

  it('rejects empty text', async () => {
    await seedSources([buildSource({ id: 't', kind: 'text', text })]);

    await expect(updateSourceText('t', ' ')).rejects.toThrow('Text is empty');
  });

  it('rejects a source that is not text', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await expect(updateSourceText('a', 'hi')).rejects.toThrow(
      'Only text sources can be edited.',
    );
  });
});

describe('createWebsiteSource', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1200;
        naturalHeight = 630;
        onload: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    vi.mocked(writeMediaFile).mockClear();
    vi.mocked(writeMediaFile).mockResolvedValue(undefined);
    vi.mocked(fetchSitePreview).mockClear();
    vi.mocked(fetchSiteImage).mockClear();
  });

  const preview = {
    url: 'https://example.com/',
    finalUrl: 'https://example.com/',
    domain: 'example.com',
    title: 'Example',
    description: null,
    favicon: null,
    ogImage: 'https://example.com/og.png',
    embed: { mode: 'iframe' as const, src: 'https://example.com/' },
  };

  it('stores the OG image as the cover', async () => {
    vi.mocked(fetchSitePreview).mockResolvedValue(preview);
    vi.mocked(fetchSiteImage).mockResolvedValue(
      new File(['image'], 'og.png', { type: 'image/png' }),
    );

    const source = await createWebsiteSource({
      id: SITE_ID,
      collectionId: COLLECTION_ID,
      url: 'https://example.com',
    });

    expect(source.id).toBe(SITE_ID);

    expect(fetchSiteImage).toHaveBeenCalledWith('https://example.com/og.png');
    expect(source).toMatchObject({
      kind: 'website',
      name: 'Example',
      collectionIds: [COLLECTION_ID],
      site: { embed: preview.embed },
      mimeType: 'image/png',
      width: 1200,
      height: 630,
      storageKey: source.id,
    });
    expect(writeMediaFile).toHaveBeenCalledWith(source.id, expect.any(File));
    expect((await fetchAllSources()).map((item) => item.id)).toContain(
      source.id,
    );
  });

  it('keeps the website when the image download fails', async () => {
    vi.mocked(fetchSitePreview).mockResolvedValue(preview);
    vi.mocked(fetchSiteImage).mockRejectedValue(new Error('Download failed'));

    const source = await createWebsiteSource({
      id: SITE_ID,
      collectionId: null,
      url: 'https://example.com',
    });

    expect(source).toMatchObject({
      kind: 'website',
      collectionIds: [],
      storageKey: null,
    });
    expect(writeMediaFile).not.toHaveBeenCalled();
  });

  it('skips the download when the site has no OG image', async () => {
    vi.mocked(fetchSitePreview).mockResolvedValue({
      ...preview,
      ogImage: null,
    });

    const source = await createWebsiteSource({
      id: SITE_ID,
      collectionId: null,
      url: 'https://example.com',
    });

    expect(fetchSiteImage).not.toHaveBeenCalled();
    expect(source.storageKey).toBeNull();
  });

  describe('when the post has a video', () => {
    const xPreview = {
      ...preview,
      url: 'https://x.com/someone/status/1',
      finalUrl: 'https://x.com/someone/status/1',
      domain: 'x.com',
      video: { url: 'https://video.twimg.com/a.mp4', title: 'A flyout demo' },
    };

    beforeEach(() => {
      vi.stubGlobal('document', {
        createElement: () => ({
          videoWidth: 1282,
          videoHeight: 1080,
          duration: 13.7,
          onloadedmetadata: null as (() => void) | null,
          set src(_value: string) {
            queueMicrotask(() => this.onloadedmetadata?.());
          },
        }),
      });
      vi.mocked(downloadSiteVideo).mockReset();
      vi.mocked(fetchSitePreview).mockResolvedValue(xPreview);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('saves the video instead of the website', async () => {
      vi.mocked(downloadSiteVideo).mockResolvedValue(
        new File(['video'], 'x-video.mp4', { type: 'video/mp4' }),
      );

      const source = await createWebsiteSource({
        id: SITE_ID,
        collectionId: COLLECTION_ID,
        url: 'https://x.com/someone/status/1',
      });

      expect(downloadSiteVideo).toHaveBeenCalledWith(
        'https://video.twimg.com/a.mp4',
      );
      expect(fetchSiteImage).not.toHaveBeenCalled();
      expect(source).toMatchObject({
        kind: 'video',
        name: 'A flyout demo',
        url: 'https://x.com/someone/status/1',
        collectionIds: [COLLECTION_ID],
        mimeType: 'video/mp4',
        width: 1282,
        height: 1080,
        durationSeconds: 13.7,
        storageKey: source.id,
      });
      expect(writeMediaFile).toHaveBeenCalledWith(source.id, expect.any(File));
      expect(source.id).toBe(SITE_ID);
    });

    it('keeps the website when the video download fails', async () => {
      vi.mocked(downloadSiteVideo).mockRejectedValue(new Error('Too large'));
      vi.mocked(fetchSiteImage).mockRejectedValue(new Error('No image'));

      const source = await createWebsiteSource({
        id: SITE_ID,
        collectionId: null,
        url: 'https://x.com/someone/status/1',
      });

      expect(source).toMatchObject({ kind: 'website', site: xPreview });
    });
  });

  it('rejects a URL with embedded credentials', async () => {
    await expect(
      createWebsiteSource({
        id: SITE_ID,
        collectionId: null,
        url: 'https://user:pass@example.com',
      }),
    ).rejects.toThrow();
    expect(fetchSitePreview).not.toHaveBeenCalled();
  });
});

describe('fetchSourcesByCollection', () => {
  it('returns newest first and hides soft-deleted sources', async () => {
    await seedSources([
      buildSource({ id: 'a', createdAt: '2026-01-01T00:00:00.000Z' }),
      buildSource({ id: 'b', createdAt: '2026-01-02T00:00:00.000Z' }),
      buildSource({
        id: 'c',
        createdAt: '2026-01-03T00:00:00.000Z',
        deletedAt: '2026-01-04T00:00:00.000Z',
      }),
    ]);

    const sources = await fetchSourcesByCollection(COLLECTION_ID);

    expect(sources.map((source) => source.id)).toEqual(['b', 'a']);
  });

  it('ignores sources from other collections', async () => {
    await seedSources([
      buildSource({ id: 'a' }),
      buildSource({
        id: 'b',
        collectionIds: ['22222222-2222-4222-8222-222222222222'],
      }),
    ]);

    const sources = await fetchSourcesByCollection(COLLECTION_ID);

    expect(sources.map((source) => source.id)).toEqual(['a']);
  });
});

describe('fetchAllSources', () => {
  it('includes library-level sources and hides soft-deleted ones', async () => {
    await seedSources([
      buildSource({ id: 'a' }),
      buildSource({
        id: 'b',
        collectionIds: [],
        createdAt: '2026-01-02T00:00:00.000Z',
      }),
      buildSource({ id: 'c', deletedAt: '2026-01-04T00:00:00.000Z' }),
    ]);

    const sources = await fetchAllSources();

    expect(sources.map((source) => source.id)).toEqual(['b', 'a']);
  });
});

describe('fetchDeletedSources', () => {
  it('returns only soft-deleted sources, most recently deleted first', async () => {
    await seedSources([
      buildSource({ id: 'a' }),
      buildSource({ id: 'b', deletedAt: '2026-01-04T00:00:00.000Z' }),
      buildSource({
        id: 'c',
        collectionIds: [],
        deletedAt: '2026-01-05T00:00:00.000Z',
      }),
    ]);

    const sources = await fetchDeletedSources();

    expect(sources.map((source) => source.id)).toEqual(['c', 'b']);
  });

  it('returns an empty list when nothing is deleted', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await expect(fetchDeletedSources()).resolves.toEqual([]);
  });
});

describe('countSourcesByCollection', () => {
  it('counts live sources per collection and skips library-level ones', async () => {
    await seedSources([
      buildSource({ id: 'a' }),
      buildSource({ id: 'b' }),
      buildSource({ id: 'c', deletedAt: '2026-01-04T00:00:00.000Z' }),
      buildSource({ id: 'd', collectionIds: [] }),
    ]);

    const counts = await countSourcesByCollection();

    expect(counts.get(COLLECTION_ID)).toBe(2);
    expect(counts.size).toBe(1);
  });
});

describe('deleteSource', () => {
  it('soft deletes the record instead of removing it', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    const deleted = await deleteSource('a');

    expect(deleted.deletedAt).not.toBeNull();
    expect(deleted.storageKey).toBe('a');
    await expect(fetchSourcesByCollection(COLLECTION_ID)).resolves.toEqual([]);
  });

  it('throws when the source does not exist', async () => {
    await expect(deleteSource('missing-id')).rejects.toThrow(
      'Source not found: missing-id',
    );
  });
});

describe('deleteSources', () => {
  it('soft deletes every source it is given', async () => {
    await seedSources([
      buildSource({ id: 'a' }),
      buildSource({ id: 'b' }),
      buildSource({ id: 'c' }),
    ]);

    const deleted = await deleteSources(['a', 'b']);

    expect(deleted.map((source) => source.id)).toEqual(['a', 'b']);
    expect(deleted.every((source) => source.deletedAt !== null)).toBe(true);
    await expect(fetchSourcesByCollection(COLLECTION_ID)).resolves.toHaveLength(
      1,
    );
  });

  it('skips ids that no longer exist', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    const deleted = await deleteSources(['a', 'missing-id']);

    expect(deleted.map((source) => source.id)).toEqual(['a']);
  });
});

describe('hardDeleteSources', () => {
  it('removes a website without a screenshot', async () => {
    await seedSources([
      buildSource({
        id: 'site',
        kind: 'website',
        storageKey: null,
        deletedAt: '2026-01-04T00:00:00.000Z',
      }),
    ]);

    await hardDeleteSources(['site']);

    expect(deleteMediaFile).not.toHaveBeenCalled();
    await expect(fetchDeletedSources()).resolves.toEqual([]);
  });

  it('removes every record and its media file', async () => {
    await seedSources([
      buildSource({ id: 'a', deletedAt: '2026-01-04T00:00:00.000Z' }),
      buildSource({ id: 'b', deletedAt: '2026-01-04T00:00:00.000Z' }),
      buildSource({ id: 'c', deletedAt: '2026-01-04T00:00:00.000Z' }),
    ]);

    const hardDeleted = await hardDeleteSources(['a', 'b']);

    expect(hardDeleted.map((source) => source.id)).toEqual(['a', 'b']);
    expect(deleteMediaFile).toHaveBeenCalledWith('a');
    expect(deleteMediaFile).toHaveBeenCalledWith('b');
    await expect(fetchDeletedSources()).resolves.toHaveLength(1);
  });

  it('skips ids that no longer exist', async () => {
    const hardDeleted = await hardDeleteSources(['missing-id']);

    expect(hardDeleted).toEqual([]);
    expect(deleteMediaFile).not.toHaveBeenCalled();
  });
});

describe('restoreSources', () => {
  it('takes every source it is given out of the trash', async () => {
    await seedSources([
      buildSource({ id: 'a', deletedAt: '2026-01-04T00:00:00.000Z' }),
      buildSource({ id: 'b', deletedAt: '2026-01-04T00:00:00.000Z' }),
      buildSource({ id: 'c', deletedAt: '2026-01-04T00:00:00.000Z' }),
    ]);

    const restored = await restoreSources(['a', 'b']);

    expect(restored.map((source) => source.id)).toEqual(['a', 'b']);
    expect(restored.every((source) => source.deletedAt === null)).toBe(true);
    await expect(fetchDeletedSources()).resolves.toHaveLength(1);
    await expect(fetchAllSources()).resolves.toHaveLength(2);
  });

  it('keeps the media file, so the restored source still points at its bytes', async () => {
    await seedSources([
      buildSource({ id: 'a', deletedAt: '2026-01-04T00:00:00.000Z' }),
    ]);

    const [restored] = await restoreSources(['a']);

    expect(restored.storageKey).toBe('a');
    expect(deleteMediaFile).not.toHaveBeenCalled();
  });

  it('skips ids that no longer exist', async () => {
    await seedSources([
      buildSource({ id: 'a', deletedAt: '2026-01-04T00:00:00.000Z' }),
    ]);

    const restored = await restoreSources(['a', 'missing-id']);

    expect(restored.map((source) => source.id)).toEqual(['a']);
  });

  it('leaves a source that was never deleted alone', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    const restored = await restoreSources(['a']);

    expect(restored).toEqual([]);
    await expect(fetchAllSources()).resolves.toHaveLength(1);
  });
});

describe('fetchSourcesByCollection with many collections', () => {
  it('finds a source in each collection it belongs to', async () => {
    const other = '22222222-2222-4222-8222-222222222222';
    await seedSources([
      buildSource({ id: 'a', collectionIds: [COLLECTION_ID, other] }),
    ]);

    expect((await fetchSourcesByCollection(COLLECTION_ID)).length).toBe(1);
    expect((await fetchSourcesByCollection(other)).length).toBe(1);

    const counts = await countSourcesByCollection();
    expect(counts.get(COLLECTION_ID)).toBe(1);
    expect(counts.get(other)).toBe(1);
  });
});

describe('nested collections', () => {
  const CHILD_ID = '33333333-3333-4333-8333-333333333333';
  const GRANDCHILD_ID = '44444444-4444-4444-8444-444444444444';

  beforeEach(async () => {
    await seedCollections([
      { id: COLLECTION_ID, parentId: null },
      { id: CHILD_ID, parentId: COLLECTION_ID },
      { id: GRANDCHILD_ID, parentId: CHILD_ID },
    ]);
  });

  it('shows sources from every folder below, newest first', async () => {
    await seedSources([
      buildSource({ id: 'a', createdAt: '2026-01-01T00:00:00.000Z' }),
      buildSource({
        id: 'b',
        collectionIds: [CHILD_ID],
        createdAt: '2026-01-02T00:00:00.000Z',
      }),
      buildSource({
        id: 'c',
        collectionIds: [GRANDCHILD_ID],
        createdAt: '2026-01-03T00:00:00.000Z',
      }),
    ]);

    const sources = await fetchSourcesByCollection(COLLECTION_ID);

    expect(sources.map((source) => source.id)).toEqual(['c', 'b', 'a']);
    expect(
      (await fetchSourcesByCollection(CHILD_ID)).map((source) => source.id),
    ).toEqual(['c', 'b']);
  });

  it('shows a source once when it is in a folder and its child', async () => {
    await seedSources([
      buildSource({ id: 'a', collectionIds: [COLLECTION_ID, GRANDCHILD_ID] }),
    ]);

    expect(await fetchSourcesByCollection(COLLECTION_ID)).toHaveLength(1);

    const counts = await countSourcesByCollection();
    expect(counts.get(COLLECTION_ID)).toBe(1);
    expect(counts.get(CHILD_ID)).toBe(1);
    expect(counts.get(GRANDCHILD_ID)).toBe(1);
  });

  it('counts sources from every folder below', async () => {
    await seedSources([
      buildSource({ id: 'a' }),
      buildSource({ id: 'b', collectionIds: [CHILD_ID] }),
      buildSource({ id: 'c', collectionIds: [GRANDCHILD_ID] }),
    ]);

    const counts = await countSourcesByCollection();

    expect(counts.get(COLLECTION_ID)).toBe(3);
    expect(counts.get(CHILD_ID)).toBe(2);
    expect(counts.get(GRANDCHILD_ID)).toBe(1);
  });

  describe('without folder sources', () => {
    const ownOnly = { includeFolders: false };

    it('shows only the sources saved right in the collection', async () => {
      await seedSources([
        buildSource({ id: 'a', createdAt: '2026-01-01T00:00:00.000Z' }),
        buildSource({ id: 'b', createdAt: '2026-01-02T00:00:00.000Z' }),
        buildSource({ id: 'c', collectionIds: [CHILD_ID] }),
        buildSource({
          id: 'd',
          deletedAt: '2026-01-03T00:00:00.000Z',
        }),
      ]);

      const sources = await fetchSourcesByCollection(COLLECTION_ID, ownOnly);

      expect(sources.map((source) => source.id)).toEqual(['b', 'a']);
    });

    it('counts only the sources saved right in each collection', async () => {
      await seedSources([
        buildSource({ id: 'a' }),
        buildSource({ id: 'b', collectionIds: [CHILD_ID] }),
        buildSource({ id: 'c', collectionIds: [GRANDCHILD_ID] }),
        buildSource({ id: 'd', collectionIds: [COLLECTION_ID, CHILD_ID] }),
      ]);

      const counts = await countSourcesByCollection(ownOnly);

      expect(counts.get(COLLECTION_ID)).toBe(2);
      expect(counts.get(CHILD_ID)).toBe(2);
      expect(counts.get(GRANDCHILD_ID)).toBe(1);
    });
  });
});

describe('updateSourceSchema', () => {
  it('trims the name and rejects an empty one', () => {
    expect(updateSourceSchema.parse({ name: '  Poster ' })).toEqual({
      name: 'Poster',
    });
    expect(() => updateSourceSchema.parse({ name: '   ' })).toThrow();
  });

  it('turns an empty url or note into null and rejects a bad url', () => {
    expect(updateSourceSchema.parse({ url: '', note: ' ' })).toEqual({
      url: null,
      note: null,
    });
    expect(() =>
      updateSourceSchema.parse({ url: 'javascript:alert(1)' }),
    ).toThrow();
    expect(() => updateSourceSchema.parse({ url: 'not a url' })).toThrow();
    expect(updateSourceSchema.parse({ url: 'https://a.com/x' }).url).toBe(
      'https://a.com/x',
    );
  });
});

describe('updateSource', () => {
  it('changes only the given fields and bumps updatedAt', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    const updated = await updateSource('a', { note: 'hello' });

    expect(updated.note).toBe('hello');
    expect(updated.name).toBe('shot');
    expect(updated.updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
    expect((await fetchAllSources())[0]?.note).toBe('hello');
  });

  it('moves a source between collections', async () => {
    const other = '22222222-2222-4222-8222-222222222222';
    await seedSources([buildSource({ id: 'a' })]);

    await updateSource('a', { collectionIds: [other] });

    expect(await fetchSourcesByCollection(COLLECTION_ID)).toEqual([]);
    expect((await fetchSourcesByCollection(other)).length).toBe(1);
  });

  it('throws for a missing source and for invalid input', async () => {
    await expect(updateSource('missing', { name: 'x' })).rejects.toThrow(
      'Source not found: missing',
    );
    await seedSources([buildSource({ id: 'a' })]);
    await expect(updateSource('a', { name: '' })).rejects.toThrow();
  });
});

describe('updateSource list changes', () => {
  it('applies add and remove to the stored lists, not to a stale copy', async () => {
    const other = '22222222-2222-4222-8222-222222222222';
    const third = '33333333-3333-4333-8333-333333333333';
    await seedSources([buildSource({ id: 'a' })]);

    // Both are built from the same stale source, like two fast clicks.
    await Promise.all([
      updateSource('a', { addCollectionIds: [other] }),
      updateSource('a', {
        addCollectionIds: [third],
        removeCollectionIds: [COLLECTION_ID],
      }),
    ]);

    const [source] = await fetchAllSources();

    expect(source.collectionIds.sort()).toEqual([other, third].sort());
  });
});

describe('updateSource tags', () => {
  it('adds and removes tags, cleaned and without repeats', async () => {
    await seedSources([buildSource({ id: 'a', tags: ['old'] })]);

    const updated = await updateSource('a', {
      addTags: ['Style: Minimal', 'style:minimal'],
      removeTags: ['old'],
    });

    expect(updated.tags).toEqual(['style:minimal']);
  });

  it('rejects a tag that breaks the rules', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await expect(updateSource('a', { addTags: ['a:b:c'] })).rejects.toThrow();
  });

  it('accepting a suggestion moves it from suggestedTags to tags', async () => {
    await seedSources([
      buildSource({ id: 'a', suggestedTags: ['warm', 'bold'] }),
    ]);

    const updated = await updateSource('a', {
      addTags: ['warm'],
      removeSuggestedTags: ['warm'],
    });

    expect(updated.tags).toEqual(['warm']);
    expect(updated.suggestedTags).toEqual(['bold']);
  });

  it('removes a tag written outside the rules, exactly as stored', async () => {
    await seedSources([
      buildSource({ id: 'a', tags: ['Calm'], suggestedTags: ['a:b:c'] }),
    ]);

    const updated = await updateSource('a', {
      removeTags: ['Calm'],
      removeSuggestedTags: ['a:b:c'],
    });

    expect(updated.tags).toEqual([]);
    expect(updated.suggestedTags).toEqual([]);
  });

  it('never suggests a tag the source already has', async () => {
    await seedSources([buildSource({ id: 'a', tags: ['warm'] })]);

    const updated = await updateSource('a', {
      addSuggestedTags: ['warm', 'calm'],
    });

    expect(updated.suggestedTags).toEqual(['calm']);
  });

  it('keeps both of two tag edits made at once', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await Promise.all([
      updateSource('a', { addTags: ['warm'] }),
      updateSource('a', { addTags: ['calm'] }),
    ]);

    const [source] = await fetchAllSources();

    expect(source.tags.sort()).toEqual(['calm', 'warm']);
  });
});

describe('saveSourcePalette', () => {
  it('saves hex colors and refuses anything else', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await saveSourcePalette('a', 'a', ['#112233']);
    const [source] = await fetchAllSources();

    expect(source.palette).toEqual(['#112233']);
    await expect(saveSourcePalette('a', 'a', ['red'])).rejects.toThrow();
  });

  it('skips the save when the file was replaced meanwhile', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await saveSourcePalette('a', 'old-file', ['#112233']);
    const [source] = await fetchAllSources();

    expect(source.palette).toBeUndefined();
  });
});

describe('changeTagGroup', () => {
  it('moves a tag on every source, in suggestions and the trash too, and merges repeats', async () => {
    await seedSources([
      buildSource({
        id: 'a',
        tags: ['minimal', 'style:minimal'],
        suggestedTags: ['minimal', 'calm'],
      }),
      buildSource({ id: 'b', tags: ['other'] }),
      buildSource({
        id: 'c',
        tags: ['minimal'],
        deletedAt: '2026-11-01T00:00:00.000Z',
      }),
    ]);

    const { count } = await changeTagGroup({
      kind: 'move',
      tag: 'minimal',
      group: 'style',
    });
    const sources = await fetchAllSources();
    const [trashed] = await fetchDeletedSources();
    const a = sources.find(({ id }) => id === 'a');
    const b = sources.find(({ id }) => id === 'b');

    expect(count).toBe(2);
    expect(a?.tags).toEqual(['style:minimal']);
    expect(a?.suggestedTags).toEqual(['calm']);
    expect(b?.tags).toEqual(['other']);
    expect(trashed.tags).toEqual(['style:minimal']);
  });

  it('renames a group member that is only a suggestion', async () => {
    await seedSources([
      buildSource({
        id: 'a',
        tags: ['style:bold'],
        suggestedTags: ['style:retro'],
      }),
    ]);

    await changeTagGroup({ kind: 'rename-group', from: 'style', to: 'look' });
    const [source] = await fetchAllSources();

    expect(source.tags).toEqual(['look:bold']);
    expect(source.suggestedTags).toEqual(['look:retro']);
  });

  it('keeps a tag added at the same time', async () => {
    await seedSources([buildSource({ id: 'a', tags: ['minimal'] })]);

    await Promise.all([
      changeTagGroup({ kind: 'move', tag: 'minimal', group: 'style' }),
      updateSource('a', { addTags: ['calm'] }),
    ]);

    const [source] = await fetchAllSources();

    expect(source.tags.sort()).toEqual(['calm', 'style:minimal']);
  });
});

describe('compressSource', () => {
  const smaller = new File(['x'], 'shot.webp', { type: 'image/webp' });

  beforeEach(() => {
    // The media mocks are shared between tests, so start each one clean.
    vi.mocked(compressMedia).mockReset();
    vi.mocked(compressMedia).mockImplementation((file) =>
      Promise.resolve(file),
    );
    vi.mocked(writeMediaFile).mockClear();
    vi.mocked(deleteMediaFile).mockClear();
    vi.mocked(readMediaFile).mockResolvedValue(new File(['original'], 'a'));
    // jsdom is not used here, so the image decoder is faked.
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1280;
        naturalHeight = 960;
        onload: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores the smaller file and updates the record to match', async () => {
    const source = buildSource({ id: 'a', sizeBytes: 1000 });
    await seedSources([source]);
    vi.mocked(compressMedia).mockResolvedValue(smaller);

    const result = await compressSource(source);

    expect(result.storageKey).not.toBe('a');
    expect(writeMediaFile).toHaveBeenCalledWith(result.storageKey, smaller);
    expect(result).toMatchObject({
      fileName: 'shot.webp',
      mimeType: 'image/webp',
      sizeBytes: 1,
      width: 1280,
      height: 960,
    });
    expect((await fetchAllSources())[0]).toMatchObject({
      fileName: 'shot.webp',
      sizeBytes: 1,
      storageKey: result.storageKey,
    });
  });

  it('leaves the source alone when compression changes nothing', async () => {
    const source = buildSource({ id: 'a' });
    await seedSources([source]);

    const result = await compressSource(source);

    expect(writeMediaFile).not.toHaveBeenCalled();
    expect(result).toBe(source);
  });

  it('removes the new file when the source was deleted for good meanwhile', async () => {
    vi.mocked(compressMedia).mockResolvedValue(smaller);

    await compressSource(buildSource({ id: 'gone' }));

    const [[compressedKey]] = vi.mocked(writeMediaFile).mock.calls;
    expect(deleteMediaFile).toHaveBeenCalledWith(compressedKey);
    expect(deleteMediaFile).not.toHaveBeenCalledWith('gone');
  });

  it('shrinks a website thumbnail and keeps it a website', async () => {
    const source = buildSource({ id: 'w', kind: 'website' });
    await seedSources([source]);
    vi.mocked(compressMedia).mockResolvedValue(smaller);

    const result = await compressSource(source);

    expect(writeMediaFile).toHaveBeenCalledWith(result.storageKey, smaller);
    expect(result).toMatchObject({
      kind: 'website',
      mimeType: 'image/webp',
      width: 1280,
      height: 960,
    });
  });
});

describe('compressSource with a video thumbnail', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(compressMedia).mockReset();
    vi.mocked(compressMedia).mockImplementation((file: File) =>
      Promise.resolve(file),
    );
  });

  it('reads video metadata for the thumbnail of a website or text', async () => {
    vi.mocked(writeMediaFile).mockResolvedValue(undefined);
    vi.mocked(readMediaFile).mockResolvedValue(new File(['original'], 'a'));
    vi.mocked(compressMedia).mockResolvedValue(
      new File(['x'], 'clip.mp4', { type: 'video/mp4' }),
    );
    stubVideoElement();
    const source = buildSource({
      id: 't',
      kind: 'text',
      text: { body: 'hi', format: 'plain', fileName: 'a.txt' },
      mimeType: 'video/quicktime',
    });
    await seedSources([source]);

    const result = await compressSource(source);

    expect(result).toMatchObject({
      kind: 'text',
      mimeType: 'video/mp4',
      width: 640,
      height: 360,
      durationSeconds: 12,
    });
  });
});

function stubVideoElement() {
  vi.stubGlobal('document', {
    createElement: () => {
      const video = {
        videoWidth: 640,
        videoHeight: 360,
        duration: 12,
        onloadedmetadata: null as (() => void) | null,
        set src(_value: string) {
          queueMicrotask(() => video.onloadedmetadata?.());
        },
      };
      return video;
    },
  });
}

describe('replaceSourceFile', () => {
  const NEW_KEY = '22222222-2222-4222-8222-222222222222';
  const photo = new File(['new photo'], 'new.jpg', { type: 'image/jpeg' });

  beforeEach(() => {
    vi.mocked(writeMediaFile).mockReset();
    vi.mocked(writeMediaFile).mockResolvedValue(undefined);
    vi.mocked(deleteMediaFile).mockClear();
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(NEW_KEY);
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1920;
        naturalHeight = 1080;
        onload: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('swaps the file under a new key and keeps the user fields', async () => {
    await seedSources([
      buildSource({
        id: 'a',
        name: 'kept',
        tags: ['blue'],
        note: 'hi',
        palette: ['#000000'],
      }),
    ]);

    const result = await replaceSourceFile('a', photo);

    // The old colors describe the old file.
    expect(result.palette).toBeUndefined();

    expect(writeMediaFile).toHaveBeenCalledWith(NEW_KEY, photo);
    expect(deleteMediaFile).toHaveBeenCalledWith('a');
    expect(result).toMatchObject({
      name: 'kept',
      tags: ['blue'],
      note: 'hi',
      collectionIds: [COLLECTION_ID],
      kind: 'image',
      storageKey: NEW_KEY,
      fileName: 'new.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: photo.size,
      width: 1920,
      height: 1080,
    });
    expect((await fetchAllSources())[0]).toEqual(result);
  });

  it('turns an image into a video', async () => {
    vi.stubGlobal('document', {
      createElement: () => {
        const video = {
          videoWidth: 640,
          videoHeight: 360,
          duration: 12,
          onloadedmetadata: null as (() => void) | null,
          set src(_value: string) {
            queueMicrotask(() => video.onloadedmetadata?.());
          },
        };
        return video;
      },
    });
    await seedSources([buildSource({ id: 'a' })]);
    const clip = new File(['clip'], 'clip.mp4', { type: 'video/mp4' });

    const result = await replaceSourceFile('a', clip);

    expect(result).toMatchObject({
      kind: 'video',
      width: 640,
      height: 360,
      durationSeconds: 12,
    });
  });

  const site = {
    url: 'https://example.com',
    finalUrl: 'https://example.com/',
    domain: 'example.com',
    title: 'Example',
    description: null,
    favicon: null,
    ogImage: null,
    embed: { mode: 'iframe' as const, src: 'https://example.com/' },
  };

  it('replaces the thumbnail of a site that can be embedded', async () => {
    await seedSources([
      buildSource({ id: 'w', kind: 'website', site, storageKey: null }),
    ]);

    const result = await replaceSourceFile('w', photo);

    expect(result).toMatchObject({
      kind: 'website',
      site,
      storageKey: NEW_KEY,
    });
    expect(deleteMediaFile).not.toHaveBeenCalled();
  });

  it('takes a video as the thumbnail of a site that can be embedded', async () => {
    stubVideoElement();
    await seedSources([buildSource({ id: 'w', kind: 'website', site })]);
    const clip = new File(['clip'], 'clip.mp4', { type: 'video/mp4' });

    const result = await replaceSourceFile('w', clip);

    expect(result).toMatchObject({
      kind: 'website',
      site,
      mimeType: 'video/mp4',
      storageKey: NEW_KEY,
      durationSeconds: 12,
    });
  });

  const text = { body: 'Brief', format: 'markdown' as const, fileName: 'a.md' };

  it('sets an image as the thumbnail of a text source', async () => {
    await seedSources([
      buildSource({ id: 't', kind: 'text', text, storageKey: null }),
    ]);

    const result = await replaceSourceFile('t', photo);

    expect(result).toMatchObject({
      kind: 'text',
      text,
      storageKey: NEW_KEY,
      mimeType: 'image/jpeg',
    });
  });

  it('sets a video as the thumbnail of a text source', async () => {
    stubVideoElement();
    await seedSources([buildSource({ id: 't', kind: 'text', text })]);
    const clip = new File(['clip'], 'clip.mp4', { type: 'video/mp4' });

    const result = await replaceSourceFile('t', clip);

    expect(result).toMatchObject({ kind: 'text', text, mimeType: 'video/mp4' });
    expect(deleteMediaFile).toHaveBeenCalledWith('t');
  });

  it('replaces the text of a text source and keeps its thumbnail', async () => {
    await seedSources([
      buildSource({ id: 't', kind: 'text', text, note: 'kept' }),
    ]);
    const file = new File(['New words'], 'new.txt', { type: 'text/plain' });

    const result = await replaceSourceFile('t', file);

    expect(result).toMatchObject({
      kind: 'text',
      note: 'kept',
      storageKey: 't',
      text: { body: 'New words', format: 'plain', fileName: 'new.txt' },
    });
    expect(writeMediaFile).not.toHaveBeenCalled();
    expect(deleteMediaFile).not.toHaveBeenCalled();
  });

  it.each([
    ['an image', () => buildSource({ id: 'a' })],
    ['a website', () => buildSource({ id: 'a', kind: 'website', site })],
  ])('rejects a text file on %s', async (_label, build) => {
    await seedSources([build()]);
    const file = new File(['words'], 'a.md', { type: 'text/markdown' });

    await expect(replaceSourceFile('a', file)).rejects.toThrow(
      'Only an image or video can replace this file.',
    );
  });

  it('turns a site that cannot be embedded into media and keeps its link', async () => {
    const blocked = { ...site, embed: { mode: 'none' as const, reason: 'x' } };
    await seedSources([
      buildSource({
        id: 'w',
        kind: 'website',
        site: blocked,
        url: 'https://example.com/',
      }),
    ]);

    const result = await replaceSourceFile('w', photo);

    expect(result).toMatchObject({
      kind: 'image',
      url: 'https://example.com/',
      storageKey: NEW_KEY,
    });
    expect(result.site).toBeUndefined();
    expect((await fetchAllSources())[0]).not.toHaveProperty('site');
  });

  it('treats a website saved without a preview as media', async () => {
    await seedSources([buildSource({ id: 'w', kind: 'website' })]);
    const clip = new File(['clip'], 'clip.mp4', { type: 'video/mp4' });
    vi.stubGlobal('document', {
      createElement: () => {
        const video = {
          videoWidth: 640,
          videoHeight: 360,
          duration: 12,
          onloadedmetadata: null as (() => void) | null,
          set src(_value: string) {
            queueMicrotask(() => video.onloadedmetadata?.());
          },
        };
        return video;
      },
    });

    const result = await replaceSourceFile('w', clip);

    expect(result.kind).toBe('video');
  });

  it('rejects an empty file', async () => {
    await seedSources([buildSource({ id: 'a' })]);

    await expect(
      replaceSourceFile('a', new File([], 'empty.png', { type: 'image/png' })),
    ).rejects.toThrow('File is empty');
  });

  it('throws for a missing source', async () => {
    await expect(replaceSourceFile('nope', photo)).rejects.toThrow(
      'Source not found: nope',
    );
  });

  it('keeps the old file when the new one cannot be stored', async () => {
    await seedSources([buildSource({ id: 'a' })]);
    vi.mocked(writeMediaFile).mockRejectedValue(new Error('disk full'));

    await expect(replaceSourceFile('a', photo)).rejects.toThrow('disk full');
    expect(deleteMediaFile).not.toHaveBeenCalled();
    expect((await fetchAllSources())[0]).toMatchObject({ storageKey: 'a' });
  });
});

describe('compressSource after a replace', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(readMediaFile).mockReset();
    vi.mocked(compressMedia).mockReset();
    vi.mocked(compressMedia).mockImplementation((file: File) =>
      Promise.resolve(file),
    );
  });

  it('drops its result when the file was replaced meanwhile', async () => {
    vi.mocked(writeMediaFile).mockClear();
    vi.mocked(writeMediaFile).mockResolvedValue(undefined);
    vi.mocked(deleteMediaFile).mockClear();
    vi.mocked(readMediaFile).mockResolvedValue(new File(['original'], 'a'));
    vi.mocked(compressMedia).mockResolvedValue(
      new File(['x'], 'shot.webp', { type: 'image/webp' }),
    );
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    const replaced = buildSource({ id: 'a', storageKey: 'new-key' });
    await seedSources([replaced]);

    const result = await compressSource(buildSource({ id: 'a' }));

    const [[compressedKey]] = vi.mocked(writeMediaFile).mock.calls;
    expect(deleteMediaFile).toHaveBeenCalledWith(compressedKey);
    expect(deleteMediaFile).not.toHaveBeenCalledWith('a');
    expect(result).toEqual(replaced);
    expect((await fetchAllSources())[0]).toEqual(replaced);
  });
});

describe('compressSource with files on the device', () => {
  const files = new Map<string, File>();
  const original = new File(['original bytes'], 'shot.png', {
    type: 'image/png',
  });
  const compressed = new File(['small'], 'shot.webp', { type: 'image/webp' });
  const photo = new File(['new photo'], 'new.jpg', { type: 'image/jpeg' });

  beforeEach(async () => {
    files.clear();
    vi.mocked(readMediaFile).mockImplementation((key) => {
      const file = files.get(key);
      return file
        ? Promise.resolve(file)
        : Promise.reject(new DOMException(key, 'NotFoundError'));
    });
    vi.mocked(writeMediaFile).mockImplementation((key, file) => {
      files.set(key, file);
      return Promise.resolve();
    });
    vi.mocked(deleteMediaFile).mockImplementation((key) => {
      files.delete(key);
      return Promise.resolve();
    });
    vi.mocked(compressMedia).mockResolvedValue(compressed);
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1280;
        naturalHeight = 960;
        onload: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    await seedSources([buildSource({ id: 'a', sizeBytes: original.size })]);
    files.set('a', original);
  });

  // The media mocks are shared with the other tests, so put the defaults back.
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(readMediaFile).mockReset();
    vi.mocked(writeMediaFile).mockReset();
    vi.mocked(writeMediaFile).mockResolvedValue(undefined);
    vi.mocked(deleteMediaFile).mockReset();
    vi.mocked(deleteMediaFile).mockResolvedValue(undefined);
    vi.mocked(compressMedia).mockReset();
    vi.mocked(compressMedia).mockImplementation((file: File) =>
      Promise.resolve(file),
    );
  });

  it('moves the smaller bytes to a new key and deletes the old file', async () => {
    const result = await compressSource(
      buildSource({ id: 'a', sizeBytes: original.size }),
    );

    expect(result.storageKey).not.toBe('a');
    expect(result).toMatchObject({
      sizeBytes: compressed.size,
      fileName: 'shot.webp',
      mimeType: 'image/webp',
    });
    expect((await fetchAllSources())[0]).toEqual(result);
    expect([...files.keys()]).toEqual([result.storageKey]);
    expect(files.get(result.storageKey ?? '')).toBe(compressed);
  });

  it('keeps the replacement when the file is replaced while compressing', async () => {
    let replaced: Source | undefined;
    vi.mocked(compressMedia).mockImplementation(async () => {
      replaced = await replaceSourceFile('a', photo);
      return compressed;
    });

    const result = await compressSource(
      buildSource({ id: 'a', sizeBytes: original.size }),
    );

    expect(replaced?.storageKey).not.toBe('a');
    expect(result).toEqual(replaced);
    expect((await fetchAllSources())[0]).toEqual(replaced);
    expect([...files.keys()]).toEqual([replaced?.storageKey]);
    expect(files.get(replaced?.storageKey ?? '')).toBe(photo);
  });

  it('leaves no file behind when the source is deleted for good while compressing', async () => {
    vi.mocked(compressMedia).mockImplementation(async () => {
      await hardDeleteSources(['a']);
      return compressed;
    });

    await compressSource(buildSource({ id: 'a', sizeBytes: original.size }));

    expect(await fetchAllSources()).toEqual([]);
    expect(files.size).toBe(0);
  });
});
