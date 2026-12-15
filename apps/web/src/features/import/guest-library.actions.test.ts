import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Collection } from '#/features/collections/collection.type';
import type { Source } from '#/features/sources/source.type';
import type { SyncApi, SyncChange } from '#/features/sync/sync.type';

let moveGuestLibrary: typeof import('./guest-library.actions').moveGuestLibrary;
let readGuestLibrarySummary: typeof import('./guest-library.actions').readGuestLibrarySummary;
let setStorageAccount: typeof import('#/features/storage/storage-account').setStorageAccount;
let getLibraryStore: typeof import('#/features/storage/library-store').getLibraryStore;
let guestLibraryStore: typeof import('#/features/storage/library-store-indexeddb').guestLibraryStore;
let fetchAllCollections: typeof import('#/features/collections/collection.actions').fetchAllCollections;
let fetchAllSources: typeof import('#/features/sources/source.actions').fetchAllSources;

// An in-memory OPFS keyed by full path, so a test sees which library a file
// went to: guests use `media/`, an account `account-<id>/media/`.
const opfs = {
  files: new Map<string, File>(),
  folders: new Set<string>(),
  beforeWrite: (_path: string) => {},
};

const GUEST_FILES = {
  'media/key-hero': 'hero bytes',
  'media/key-site': 'thumbnail bytes',
  'media/key-regular': 'regular bytes',
  'media/key-bold': 'bold bytes',
  'media/key-trashed': 'trashed bytes',
};

const COLLECTIONS = [
  buildCollection('moodboard'),
  buildCollection('type', { parentId: 'moodboard' }),
];

const SOURCES = [
  buildSource('hero', {
    collectionIds: ['moodboard', 'type'],
    note: 'from the kickoff',
    tags: ['style:minimal'],
    palette: ['#aabbcc'],
    storageKey: 'key-hero',
    sizeBytes: 'hero bytes'.length,
  }),
  buildSource('site', {
    kind: 'website',
    url: 'https://example.com',
    storageKey: 'key-site',
    sizeBytes: 'thumbnail bytes'.length,
  }),
  buildSource('font', {
    kind: 'font',
    collectionIds: ['type'],
    font: {
      family: 'Inter',
      sample: 'Warm and slow',
      coverFace: 'key-bold',
      faces: [buildFace('key-regular', 400), buildFace('key-bold', 700)],
    },
  }),
  buildSource('text', {
    kind: 'text',
    text: { body: '# Brief', format: 'markdown', fileName: 'brief.md' },
  }),
  buildSource('trashed', {
    storageKey: 'key-trashed',
    sizeBytes: 'trashed bytes'.length,
    deletedAt: '2026-03-01T00:00:00.000Z',
  }),
];

beforeEach(async () => {
  vi.resetModules();
  indexedDB = new IDBFactory();
  opfs.files = new Map();
  opfs.folders = new Set();
  opfs.beforeWrite = () => {};
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: { getDirectory: () => Promise.resolve(fakeFolder('')) },
  });

  ({ moveGuestLibrary, readGuestLibrarySummary } =
    await import('./guest-library.actions'));
  ({ setStorageAccount } = await import('#/features/storage/storage-account'));
  ({ getLibraryStore } = await import('#/features/storage/library-store'));
  ({ guestLibraryStore } =
    await import('#/features/storage/library-store-indexeddb'));
  ({ fetchAllCollections } =
    await import('#/features/collections/collection.actions'));
  ({ fetchAllSources } = await import('#/features/sources/source.actions'));
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'storage');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('readGuestLibrarySummary', () => {
  it('counts what the guest saved while an account is open', async () => {
    await seedGuest();
    setStorageAccount('alice');

    expect(await readGuestLibrarySummary()).toEqual({
      sourceCount: 5,
      collectionCount: 2,
    });
  });

  it('is null for an empty guest library, also when the account has records', async () => {
    setStorageAccount('alice');
    await getLibraryStore().putSources([buildSource('mine')]);

    expect(await readGuestLibrarySummary()).toBeNull();
  });

  it('is null when only deleted collections are left', async () => {
    await seedGuest({
      collections: [buildCollection('gone', { deletedAt: '2026-02-01' })],
      sources: [],
    });
    setStorageAccount('alice');

    expect(await readGuestLibrarySummary()).toBeNull();
  });

  it('is null in the desktop app, which ignores accounts', async () => {
    await seedGuest();
    setStorageAccount('alice');
    vi.stubGlobal('window', { madoDesktop: {} });

    expect(await readGuestLibrarySummary()).toBeNull();
  });
});

describe('moveGuestLibrary', () => {
  it('copies nested collections, sources, the trash and every file unchanged', async () => {
    await seedGuest();
    setStorageAccount('alice');

    const result = await moveGuestLibrary(() => {});

    expect(result).toEqual({
      sourceCount: 5,
      collectionCount: 2,
      existingCount: 0,
      failedCount: 0,
      missingFileCount: 0,
    });
    expect(await readAccount()).toEqual({
      collections: byId(COLLECTIONS),
      sources: byId(SOURCES),
    });
    expect(await filesIn('account-alice/')).toEqual(GUEST_FILES);
  });

  it('keeps fields this code does not know, so a new one is never lost', async () => {
    const source = { ...buildSource('new'), addedLater: 'kept' };
    const collection = { ...buildCollection('new'), addedLater: 'kept' };
    await seedGuest({ collections: [collection], sources: [source] });
    setStorageAccount('alice');

    await moveGuestLibrary(() => {});

    expect(await readAccount()).toEqual({
      collections: [collection],
      sources: [source],
    });
  });

  it('leaves the guest records and files as they were', async () => {
    await seedGuest();
    setStorageAccount('alice');

    await moveGuestLibrary(() => {});

    expect(byId(await guestLibraryStore.listCollections())).toEqual(
      byId(COLLECTIONS),
    );
    expect(byId(await guestLibraryStore.listSources())).toEqual(byId(SOURCES));
    expect(await filesIn('')).toMatchObject(GUEST_FILES);
  });

  it('reports progress for each source', async () => {
    await seedGuest();
    setStorageAccount('alice');
    const onProgress = vi.fn();

    await moveGuestLibrary(onProgress);

    expect(onProgress.mock.calls.map(([progress]) => progress)).toEqual(
      [1, 2, 3, 4, 5].map((done) => ({ done, total: 5 })),
    );
  });

  it('makes no copies when it runs twice, one after the other or at once', async () => {
    await seedGuest();
    setStorageAccount('alice');

    const [, second] = await Promise.all([
      moveGuestLibrary(() => {}),
      moveGuestLibrary(() => {}),
    ]);
    const third = await moveGuestLibrary(() => {});

    for (const result of [second, third]) {
      expect(result).toMatchObject({
        sourceCount: 0,
        collectionCount: 0,
        existingCount: 5,
        failedCount: 0,
      });
    }
    expect((await readAccount()).sources).toHaveLength(5);
    expect(await filesIn('account-alice/')).toEqual(GUEST_FILES);
  });

  it('never overwrites a record that is already in the account', async () => {
    await seedGuest();
    setStorageAccount('alice');
    const mine = buildSource('hero', { name: 'renamed here' });
    const folder = buildCollection('moodboard', { name: 'Renamed here' });
    await getLibraryStore().putSources([mine]);
    await getLibraryStore().putCollections([folder]);

    const result = await moveGuestLibrary(() => {});

    expect(result).toMatchObject({
      sourceCount: 4,
      collectionCount: 1,
      existingCount: 1,
    });
    expect(await getLibraryStore().getSource('hero')).toEqual(mine);
    expect(await getLibraryStore().getCollection('moodboard')).toEqual(folder);
  });

  it('stops on a full disk and finishes when it runs again', async () => {
    await seedGuest();
    setStorageAccount('alice');
    opfs.beforeWrite = (path) => {
      if (path.endsWith('key-bold')) {
        throw new DOMException('Full', 'QuotaExceededError');
      }
    };

    await expect(moveGuestLibrary(() => {})).rejects.toThrow();
    // A card whose file never arrived would stay broken, because a rerun skips it.
    expect(await getLibraryStore().getSource('font')).toBeUndefined();
    expect(await filesIn('account-alice/')).not.toHaveProperty(
      'media/key-regular',
    );

    opfs.beforeWrite = () => {};
    await moveGuestLibrary(() => {});

    expect((await readAccount()).sources).toEqual(byId(SOURCES));
    expect(await filesIn('account-alice/')).toEqual(GUEST_FILES);
  });

  it('counts one failed source, copies the rest, and gets it on the next run', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await seedGuest();
    setStorageAccount('alice');
    opfs.beforeWrite = (path) => {
      if (path.endsWith('key-hero')) throw new Error('disk hiccup');
    };

    const first = await moveGuestLibrary(() => {});
    opfs.beforeWrite = () => {};
    const second = await moveGuestLibrary(() => {});

    expect(first).toMatchObject({ sourceCount: 4, failedCount: 1 });
    expect(second).toMatchObject({ sourceCount: 1, existingCount: 4 });
    expect((await readAccount()).sources).toEqual(byId(SOURCES));
  });

  it('keeps the record of a source whose file the guest library lost', async () => {
    await seedGuest();
    opfs.files.delete('media/key-site');
    setStorageAccount('alice');

    const result = await moveGuestLibrary(() => {});

    expect(result).toMatchObject({ sourceCount: 5, missingFileCount: 1 });
    expect(await getLibraryStore().getSource('site')).toMatchObject({
      url: 'https://example.com',
    });
  });

  it('does not send new saves to the trash when their collection was deleted in the account', async () => {
    await seedGuest({
      sources: [buildSource('new-save', { collectionIds: ['moodboard'] })],
    });
    setStorageAccount('alice');
    await getLibraryStore().putCollections([
      buildCollection('moodboard', { deletedAt: '2026-04-01T00:00:00.000Z' }),
    ]);

    await moveGuestLibrary(() => {});
    // Listing collections finishes pending deletes, which trashes linked sources.
    const collections = await fetchAllCollections();

    expect(collections.map(({ id, parentId }) => [id, parentId])).toEqual([
      ['type', null],
    ]);
    expect(await fetchAllSources()).toMatchObject([
      { id: 'new-save', collectionIds: [] },
    ]);
  });

  it('gives each account on this device its own copy', async () => {
    await seedGuest();
    setStorageAccount('alice');
    await moveGuestLibrary(() => {});
    setStorageAccount('bob');

    const result = await moveGuestLibrary(() => {});

    expect(result).toMatchObject({ sourceCount: 5, existingCount: 0 });
    expect(await filesIn('account-bob/')).toEqual(GUEST_FILES);
  });

  it('syncs the copied records and files like any other save', async () => {
    vi.stubEnv('VITE_FLAG_SYNC', 'true');
    await seedGuest();
    setStorageAccount('alice');
    await moveGuestLibrary(() => {});
    const { runSync } = await import('#/features/sync/sync.actions');
    const server = createEmptyServer();

    await runSync(server.api);

    expect(server.pushedIds()).toEqual(
      [...COLLECTIONS, ...SOURCES].map(({ id }) => id).sort(),
    );
    expect(server.uploadedKeys()).toEqual(
      Object.keys(GUEST_FILES)
        .map((path) => path.replace('media/', ''))
        .sort(),
    );
  });
});

// *** seedGuest ***
async function seedGuest({
  collections = COLLECTIONS,
  sources = SOURCES,
} = {}) {
  await getLibraryStore().putCollections(collections);
  await getLibraryStore().putSources(sources);
  opfs.folders.add('media/');
  for (const [path, body] of Object.entries(GUEST_FILES)) {
    opfs.files.set(path, new File([body], path));
  }
}

// *** readAccount ***
async function readAccount() {
  return {
    collections: byId(await getLibraryStore().listCollections()),
    sources: byId(await getLibraryStore().listSources()),
  };
}

// *** filesIn ***
async function filesIn(folder: string): Promise<Record<string, string>> {
  const entries = [...opfs.files].filter(([path]) => path.startsWith(folder));
  return Object.fromEntries(
    await Promise.all(
      entries.map(async ([path, file]) => [
        path.slice(folder.length),
        await file.text(),
      ]),
    ),
  );
}

// *** fakeFolder ***
function fakeFolder(path: string) {
  return {
    getDirectoryHandle: async (
      name: string,
      { create = false }: { create?: boolean } = {},
    ) => {
      const child = `${path}${name}/`;
      if (create) opfs.folders.add(child);
      if (!opfs.folders.has(child)) throw notFound(child);
      return fakeFolder(child);
    },
    getFileHandle: async (
      name: string,
      { create = false }: { create?: boolean } = {},
    ) => {
      const key = `${path}${name}`;
      if (!create && !opfs.files.has(key)) throw notFound(key);
      return {
        getFile: async () => opfs.files.get(key),
        createWritable: async () => ({
          write: async (file: File) => {
            opfs.beforeWrite(key);
            opfs.files.set(key, file);
          },
          close: async () => {},
          abort: async () => {},
        }),
      };
    },
    removeEntry: async (name: string) => {
      if (!opfs.files.delete(`${path}${name}`)) throw notFound(name);
    },
  };
}

// *** notFound ***
function notFound(path: string) {
  return new DOMException(path, 'NotFoundError');
}

// *** createEmptyServer ***
// Accepts everything, like the API for an account that never synced.
function createEmptyServer() {
  const pushed: SyncChange[] = [];
  const uploaded: string[] = [];
  const api: SyncApi = {
    listChanges: async () => ({
      records: [],
      cursor: 0,
      more: false,
      reset: false,
    }),
    push: async (changes) => {
      pushed.push(...changes);
      return changes.map(({ id }, index) => ({
        id,
        status: 'accepted',
        version: index + 1,
      }));
    },
    signUploads: async (files) => files.map(({ key }) => ({ key, url: key })),
    signDownloads: async () => [],
    uploadFile: async (url) => {
      uploaded.push(url);
    },
    downloadFile: async () => null,
  };
  return {
    api,
    pushedIds: () => pushed.map(({ id }) => id).sort(),
    uploadedKeys: () => [...uploaded].sort(),
  };
}

// *** byId ***
function byId<T extends { id: string }>(records: T[]): T[] {
  return [...records].sort((first, second) =>
    first.id.localeCompare(second.id),
  );
}

// *** buildCollection ***
function buildCollection(
  id: string,
  overrides: Partial<Collection> = {},
): Collection {
  return {
    id,
    name: id,
    parentId: null,
    color: null,
    saveCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

// *** buildSource ***
function buildSource(id: string, overrides: Partial<Source> = {}): Source {
  return {
    id,
    name: id,
    url: null,
    note: null,
    tags: [],
    collectionIds: [],
    kind: 'image',
    fileName: '',
    mimeType: '',
    sizeBytes: 0,
    width: null,
    height: null,
    durationSeconds: null,
    storageKey: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

// *** buildFace ***
function buildFace(storageKey: string, weight: number) {
  return {
    storageKey,
    fileName: `${storageKey}.woff2`,
    mimeType: 'font/woff2',
    sizeBytes:
      GUEST_FILES[`media/${storageKey}` as keyof typeof GUEST_FILES].length,
    weight,
    style: 'normal' as const,
  };
}
