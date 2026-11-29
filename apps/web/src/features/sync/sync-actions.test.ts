import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Collection } from '../collections/collection-types';
import type { Source } from '../sources/source-types';

import type {
  SyncApi,
  SyncChange,
  SyncLocalRecord,
  SyncRecord,
  SyncState,
} from './sync.type';

let runSync: typeof import('./sync-actions').runSync;
let planPush: typeof import('./sync-actions').planPush;
let setStorageAccount: typeof import('../storage/storage-account').setStorageAccount;
let getLibraryStore: typeof import('../storage/library-store').getLibraryStore;
let hardDeleteSources: typeof import('../sources/source-actions').hardDeleteSources;
let updateSource: typeof import('../sources/source-actions').updateSource;
let deleteMediaFile: typeof import('../sources/source-media').deleteMediaFile;

const SOURCE_A = '7f0c8c59-6a3e-4c1e-9d6c-0a4c1e2b3d4f';
const SOURCE_B = '2b1e4c3d-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const SOURCE_C = '3c2f5d4e-6a7b-4c8d-9e0f-1a2b3c4d5e6f';
const COLLECTION = '11111111-1111-4111-8111-111111111111';
const OLD_TIME = '2020-01-01T00:00:00.000Z';

vi.mock('../sources/source-media', () => ({
  isMediaStorageSupported: false,
  compressMedia: vi.fn((file: File) => Promise.resolve(file)),
  deleteMediaFile: vi.fn(() => Promise.resolve()),
  readMediaFile: vi.fn(),
  writeMediaFile: vi.fn(() => Promise.resolve()),
  fetchSitePreview: vi.fn(),
  fetchSiteImage: vi.fn(),
  downloadSiteVideo: vi.fn(),
}));

function buildSource(id: string, overrides: Partial<Source> = {}): Source {
  return {
    id,
    name: 'shot',
    url: null,
    note: null,
    tags: [],
    collectionIds: [],
    kind: 'image',
    fileName: 'shot.png',
    mimeType: 'image/png',
    sizeBytes: 1024,
    width: 800,
    height: 600,
    durationSeconds: null,
    storageKey: id,
    createdAt: OLD_TIME,
    updatedAt: OLD_TIME,
    deletedAt: null,
    ...overrides,
  };
}

function buildCollection(id: string): Collection {
  return {
    id,
    name: 'Moodboard',
    parentId: null,
    color: null,
    saveCount: 0,
    createdAt: OLD_TIME,
    updatedAt: OLD_TIME,
    deletedAt: null,
  };
}

// The same rules as apps/api/src/sync/sync-store.ts, kept in memory.
function createFakeServer({ pageSize = 2 } = {}) {
  let version = 0;
  let rows = new Map<string, SyncRecord>();
  let pushes: SyncChange[][] = [];
  let requests = 0;

  const api: SyncApi = {
    listChanges: async (since) => {
      requests += 1;
      const newer = [...rows.values()]
        .filter((row) => row.version > since)
        .sort((a, b) => a.version - b.version);
      const records = newer.slice(0, pageSize);
      return {
        records,
        cursor: records.at(-1)?.version ?? since,
        more: newer.length > pageSize,
      };
    },
    push: async (changes) => {
      requests += 1;
      pushes = [...pushes, changes];
      return changes.map((change) => {
        const current = rows.get(change.id);
        if ((current?.version ?? null) !== change.baseVersion) {
          return {
            id: change.id,
            status: 'rejected' as const,
            record: current ?? null,
          };
        }
        version += 1;
        rows = new Map(rows).set(change.id, {
          id: change.id,
          kind: change.kind,
          data: change.data,
          version,
        });
        return { id: change.id, status: 'accepted' as const, version };
      });
    },
  };

  return {
    api,
    rows: () => rows,
    pushes: () => pushes,
    requests: () => requests,
  };
}

async function onDevice<T>(device: string, task: () => Promise<T>) {
  setStorageAccount(device);
  return task();
}

async function sourceNames(device: string) {
  return onDevice(device, async () =>
    (await getLibraryStore().listSources())
      .map((source) => `${source.id.slice(0, 1)}:${source.name}`)
      .sort(),
  );
}

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('VITE_FLAG_SYNC', 'true');
  indexedDB = new IDBFactory();

  ({ runSync, planPush } = await import('./sync-actions'));
  ({ setStorageAccount } = await import('../storage/storage-account'));
  ({ getLibraryStore } = await import('../storage/library-store'));
  ({ hardDeleteSources, updateSource } =
    await import('../sources/source-actions'));
  ({ deleteMediaFile } = await import('../sources/source-media'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('runSync', () => {
  it('brings two devices with different edits to the same records', async () => {
    const server = createFakeServer();
    await onDevice('a', async () => {
      await getLibraryStore().putSources([buildSource(SOURCE_A)]);
      await getLibraryStore().putCollections([buildCollection(COLLECTION)]);
    });
    await onDevice('b', () =>
      getLibraryStore().putSources([buildSource(SOURCE_B)]),
    );

    for (const device of ['a', 'b', 'a', 'b']) {
      await onDevice(device, () => runSync(server.api));
    }

    expect(await sourceNames('a')).toEqual(await sourceNames('b'));
    expect(await sourceNames('a')).toHaveLength(2);
    const collections = await onDevice('b', () =>
      getLibraryStore().listCollections(),
    );
    expect(collections.map((collection) => collection.id)).toEqual([
      COLLECTION,
    ]);
  });

  it('keeps the server copy when both devices edit one record', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));

    await onDevice('a', () => updateSource(SOURCE_A, { name: 'From A' }));
    await onDevice('b', () => updateSource(SOURCE_A, { name: 'From B' }));
    await onDevice('a', () => runSync(server.api));
    const changedLocally = await onDevice('b', () => runSync(server.api));

    expect(changedLocally).toBe(true);
    expect(await sourceNames('a')).toEqual(['7:From A']);
    expect(await sourceNames('b')).toEqual(['7:From A']);
  });

  it('removes a source deleted for good on another device, with its file', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));

    await onDevice('a', () => hardDeleteSources([SOURCE_A]));
    await onDevice('a', () => runSync(server.api));
    vi.mocked(deleteMediaFile).mockClear();
    await onDevice('b', () => runSync(server.api));

    expect(await sourceNames('b')).toEqual([]);
    expect(deleteMediaFile).toHaveBeenCalledWith(SOURCE_A);
    expect(server.rows().get(SOURCE_A)?.data).toBeNull();
  });

  it('loses and duplicates nothing when the push reply never arrives', async () => {
    const server = createFakeServer();
    const flaky: SyncApi = {
      ...server.api,
      push: async (changes) => {
        await server.api.push(changes);
        throw new Error('connection dropped');
      },
    };
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );

    await expect(onDevice('a', () => runSync(flaky))).rejects.toThrow(
      'connection dropped',
    );
    await onDevice('a', () => runSync(server.api));
    const pushesBefore = server.pushes().length;
    await onDevice('a', () => runSync(server.api));

    expect(server.rows().size).toBe(1);
    expect(await sourceNames('a')).toEqual(['7:shot']);
    expect(server.pushes()).toHaveLength(pushesBefore);
  });

  it('keeps the versions of pushed batches when a later batch fails', async () => {
    const server = createFakeServer();
    let pushCalls = 0;
    const failsSecondPush: SyncApi = {
      ...server.api,
      push: async (changes) => {
        pushCalls += 1;
        if (pushCalls === 2) throw new Error('offline');
        return server.api.push(changes);
      },
    };
    const bigText = { body: 'x'.repeat(900_000), format: 'plain' as const };
    await onDevice('a', () =>
      getLibraryStore().putSources(
        [SOURCE_A, SOURCE_B, SOURCE_C].map((id) =>
          buildSource(id, {
            kind: 'text',
            text: { ...bigText, fileName: 'a.txt' },
          }),
        ),
      ),
    );
    await expect(onDevice('a', () => runSync(failsSecondPush))).rejects.toThrow(
      'offline',
    );

    // Ids sort as B, C, A, so B went out in the first batch, which succeeded.
    await onDevice('a', () => updateSource(SOURCE_B, { name: 'Newer' }));
    await onDevice('a', () => runSync(server.api));

    expect(server.rows().get(SOURCE_B)?.data).toMatchObject({ name: 'Newer' });
    expect(
      (await sourceNames('a')).filter((name) => name.startsWith('2')),
    ).toEqual(['2:Newer']);
  });

  it('pushes imported records that keep an old updatedAt', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([
        buildSource(SOURCE_A, { updatedAt: OLD_TIME }),
      ]),
    );

    await onDevice('a', () => runSync(server.api));

    expect(server.rows().get(SOURCE_A)?.data).toMatchObject({
      updatedAt: OLD_TIME,
    });
  });

  it('does not push a collection again when only its saveCount changed', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putCollections([buildCollection(COLLECTION)]),
    );
    await onDevice('a', () => runSync(server.api));

    await onDevice('a', () =>
      getLibraryStore().putCollections([
        { ...buildCollection(COLLECTION), saveCount: 5 },
      ]),
    );
    await onDevice('a', () => runSync(server.api));

    expect(server.pushes()).toHaveLength(1);
  });

  it('pulls every page', async () => {
    const server = createFakeServer({ pageSize: 1 });
    await onDevice('a', () =>
      getLibraryStore().putSources(
        [SOURCE_A, SOURCE_B, SOURCE_C].map((id) => buildSource(id)),
      ),
    );
    await onDevice('a', () => runSync(server.api));

    await onDevice('b', () => runSync(server.api));

    expect(await sourceNames('b')).toHaveLength(3);
  });

  it('splits a big push into requests under the size budget', async () => {
    const server = createFakeServer();
    const bigText = { body: 'x'.repeat(900_000), format: 'plain' as const };
    await onDevice('a', () =>
      getLibraryStore().putSources(
        [SOURCE_A, SOURCE_B, SOURCE_C].map((id) =>
          buildSource(id, {
            kind: 'text',
            text: { ...bigText, fileName: 'a.txt' },
          }),
        ),
      ),
    );

    await onDevice('a', () => runSync(server.api));

    expect(server.pushes().map((changes) => changes.length)).toEqual([2, 1]);
  });

  it('sends nothing when the flag is off or no one is signed in', async () => {
    const server = createFakeServer();
    await runSync(server.api);
    vi.stubEnv('VITE_FLAG_SYNC', 'false');
    await onDevice('a', () => runSync(server.api));

    expect(server.requests()).toBe(0);
  });

  it('names the local account on every request', async () => {
    const fetchMock = vi.fn((url: string, _init: RequestInit) =>
      Promise.resolve(
        Response.json(
          url.endsWith('/push')
            ? { results: [] }
            : { records: [], cursor: 0, more: false },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync());

    expect(
      fetchMock.mock.calls.map(([url, init]) => [
        url.split('?')[0],
        new Headers(init.headers).get('x-mado-account'),
      ]),
    ).toEqual([
      ['/api/v1/sync/changes', 'a'],
      ['/api/v1/sync/push', 'a'],
    ]);
  });
});

describe('planPush', () => {
  const state: SyncState = {
    cursor: 5,
    records: new Map([
      [SOURCE_A, { kind: 'source', version: 3, hash: 'same' }],
      [COLLECTION, { kind: 'collection', version: 4, hash: 'old' }],
    ]),
  };
  const local = (id: string, hash: string): SyncLocalRecord => ({
    id,
    kind: id === COLLECTION ? 'collection' : 'source',
    data: { id },
    hash,
  });

  it('sends new and changed records with the version they were based on', () => {
    expect(
      planPush(
        [
          local(SOURCE_A, 'same'),
          local(COLLECTION, 'new'),
          local(SOURCE_B, 'b'),
        ],
        state,
      ),
    ).toEqual([
      {
        id: COLLECTION,
        kind: 'collection',
        baseVersion: 4,
        data: { id: COLLECTION },
        hash: 'new',
      },
      {
        id: SOURCE_B,
        kind: 'source',
        baseVersion: null,
        data: { id: SOURCE_B },
        hash: 'b',
      },
    ]);
  });

  it('sends a tombstone for a synced record that is gone on this device', () => {
    expect(planPush([local(COLLECTION, 'old')], state)).toEqual([
      {
        id: SOURCE_A,
        kind: 'source',
        baseVersion: 3,
        data: null,
        hash: null,
      },
    ]);
  });
});
