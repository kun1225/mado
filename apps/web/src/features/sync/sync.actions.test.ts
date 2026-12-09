import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Collection } from '#/features/collections/collection.type';
import type { Source } from '#/features/sources/source.type';

import type {
  SyncApi,
  SyncChange,
  SyncLocalRecord,
  SyncRecord,
  SyncState,
} from './sync.type';

let runSync: typeof import('./sync.actions').runSync;
let syncNow: typeof import('./sync.actions').syncNow;
let syncAfterEdit: typeof import('./sync.actions').syncAfterEdit;
let isFirstSync: typeof import('./sync.actions').isFirstSync;
let planPush: typeof import('./sync.actions').planPush;
let setStorageAccount: typeof import('#/features/storage/storage-account').setStorageAccount;
let getLibraryStore: typeof import('#/features/storage/library-store').getLibraryStore;
let hardDeleteSources: typeof import('#/features/sources/source.actions').hardDeleteSources;
let updateSource: typeof import('#/features/sources/source.actions').updateSource;
let compressSource: typeof import('#/features/sources/source.actions').compressSource;
let compressMedia: typeof import('#/features/sources/source-media').compressMedia;
let deleteMediaFile: typeof import('#/features/sources/source-media').deleteMediaFile;

const SOURCE_A = '7f0c8c59-6a3e-4c1e-9d6c-0a4c1e2b3d4f';
const SOURCE_B = '2b1e4c3d-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const SOURCE_C = '3c2f5d4e-6a7b-4c8d-9e0f-1a2b3c4d5e6f';
const COLLECTION = '11111111-1111-4111-8111-111111111111';
const OLD_TIME = '2020-01-01T00:00:00.000Z';

// Each fake device has its own media folder, like OPFS per account.
const media = vi.hoisted(() => ({
  device: '',
  files: new Map<string, File>(),
}));

vi.mock('#/features/sources/source-media', () => ({
  isMediaStorageSupported: false,
  compressMedia: vi.fn((file: File) => Promise.resolve(file)),
  deleteMediaFile: vi.fn((key: string) => {
    media.files.delete(`${media.device}/${key}`);
    return Promise.resolve();
  }),
  readMediaFile: vi.fn((key: string) => {
    const file = media.files.get(`${media.device}/${key}`);
    return file
      ? Promise.resolve(file)
      : Promise.reject(new DOMException(key, 'NotFoundError'));
  }),
  writeMediaFile: vi.fn((key: string, file: File) => {
    media.files.set(`${media.device}/${key}`, file);
    return Promise.resolve();
  }),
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

// The same rules as apps/api/src/sync/sync.store.ts, kept in memory, plus an
// in-memory R2. A signed upload URL carries its size, like the real one.
function createFakeServer({ pageSize = 2 } = {}) {
  let version = 0;
  let rows = new Map<string, SyncRecord>();
  let pushes: SyncChange[][] = [];
  let requests = 0;
  let bucket = new Map<string, Blob>();
  let log: string[] = [];
  let storageFull = false;

  const api: SyncApi = {
    signUploads: async (files) => {
      requests += 1;
      if (storageFull) return 'storage-full';
      return files.map(({ key, sizeBytes }) => ({
        key,
        url: `r2:${key}:${sizeBytes}`,
      }));
    },
    // Like the API: only files an upload was signed for get a URL.
    signDownloads: async (keys) => {
      requests += 1;
      return keys
        .filter((key) => bucket.has(key))
        .map((key) => ({ key, url: `r2:${key}` }));
    },
    uploadFile: async (url, file) => {
      const [, key = '', size] = url.split(':');
      if (file.size !== Number(size)) throw new Error('size does not match');
      bucket = new Map(bucket).set(key, file);
      log = [...log, `upload ${key}`];
    },
    downloadFile: async (url) => bucket.get(url.split(':')[1] ?? '') ?? null,
    listChanges: async (since, anchor) => {
      requests += 1;
      // Like the API: a missing or older anchor means the database went back in time.
      const current = anchor ? rows.get(anchor.id) : undefined;
      if (anchor && (!current || current.version < anchor.version)) {
        return { records: [], cursor: 0, more: false, reset: true };
      }
      const newer = [...rows.values()]
        .filter((row) => row.version > since)
        .sort((a, b) => a.version - b.version);
      const records = newer.slice(0, pageSize);
      return {
        records,
        cursor: records.at(-1)?.version ?? since,
        more: newer.length > pageSize,
        reset: false,
      };
    },
    push: async (changes) => {
      requests += 1;
      pushes = [...pushes, changes];
      log = [...log, `push ${changes.map((change) => change.id).join(',')}`];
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
    bucket: () => bucket,
    log: () => log,
    fillStorage: () => {
      storageFull = true;
    },
    // Like restoring Postgres: the rows and the version sequence go back. R2 does not.
    snapshot: () => ({ version, rows }),
    restore: (backup: { version: number; rows: Map<string, SyncRecord> }) => {
      version = backup.version;
      rows = backup.rows;
    },
  };
}

async function onDevice<T>(device: string, task: () => Promise<T>) {
  setStorageAccount(device);
  media.device = device;
  return task();
}

/** A source and its file on this device, like adding an image does. */
async function addSourceWithFile(id: string, bytes = 1024) {
  media.files.set(
    `${media.device}/${id}`,
    new File([new Uint8Array(bytes)], id),
  );
  await getLibraryStore().putSources([buildSource(id, { sizeBytes: bytes })]);
}

const fileOn = (device: string, key: string) =>
  media.files.get(`${device}/${key}`);

/** Runs the real compression on this device, with a compressor that makes `bytes`. */
async function compressOnDevice(id: string, bytes: number): Promise<Source> {
  const source = await getLibraryStore().getSource(id);
  if (!source) throw new Error(`No source ${id}`);
  vi.mocked(compressMedia).mockResolvedValueOnce(
    new File([new Uint8Array(bytes)], 'shot.webp', { type: 'image/webp' }),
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
  return compressSource(source);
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
  media.files = new Map();

  ({ runSync, planPush, syncNow, syncAfterEdit, isFirstSync } =
    await import('./sync.actions'));
  ({ setStorageAccount } = await import('#/features/storage/storage-account'));
  ({ getLibraryStore } = await import('#/features/storage/library-store'));
  ({ hardDeleteSources, updateSource, compressSource } =
    await import('#/features/sources/source.actions'));
  ({ compressMedia, deleteMediaFile } =
    await import('#/features/sources/source-media'));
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

  // After a restore, new writes can bring the newest version back up to this
  // device's cursor, so only the record it saw at the cursor can tell.
  it('starts over when the server went back to before this device synced', async () => {
    const server = createFakeServer();
    await onDevice('a', () => addSourceWithFile(SOURCE_A));
    await onDevice('a', () => runSync(server.api));
    const backup = server.snapshot();
    await onDevice('a', () => addSourceWithFile(SOURCE_B));
    await onDevice('a', () => runSync(server.api));

    server.restore(backup);
    await onDevice('b', () =>
      getLibraryStore().putCollections([buildCollection(COLLECTION)]),
    );
    await onDevice('b', () => runSync(server.api));
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));

    expect(await sourceNames('b')).toEqual(await sourceNames('a'));
    expect(await sourceNames('a')).toHaveLength(2);
    expect(fileOn('b', SOURCE_B)).toBeDefined();
    const collections = await onDevice('a', () =>
      getLibraryStore().listCollections(),
    );
    expect(collections.map((collection) => collection.id)).toEqual([
      COLLECTION,
    ]);
  });

  it('sends the newest record it knows with every pull', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync(server.api));
    const fetchMock = vi.fn((url: string, _init: RequestInit) =>
      Promise.resolve(
        Response.json(
          url.includes('/changes')
            ? { records: [], cursor: 1, more: false, reset: false }
            : url.endsWith('/push')
              ? { results: [] }
              : { urls: [] },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await onDevice('a', () => runSync());

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `/api/v1/sync/changes?since=0&anchor=${SOURCE_A}&anchorVersion=1`,
    );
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
            : url.endsWith('-urls')
              ? { urls: [] }
              : { records: [], cursor: 0, more: false, reset: false },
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
      ['/api/v1/sync/files/download-urls', 'a'],
      ['/api/v1/sync/push', 'a'],
    ]);
  });
});

describe('runSync with files', () => {
  it('uploads a new source file before pushing its record', async () => {
    const server = createFakeServer();
    await onDevice('a', () => addSourceWithFile(SOURCE_A));

    await onDevice('a', () => runSync(server.api));

    expect(server.log()).toEqual([`upload ${SOURCE_A}`, `push ${SOURCE_A}`]);
    expect(server.bucket().get(SOURCE_A)?.size).toBe(1024);
  });

  it('gives another device the file before it shows the record', async () => {
    const server = createFakeServer();
    await onDevice('a', () => addSourceWithFile(SOURCE_A));
    await onDevice('a', () => runSync(server.api));

    await onDevice('b', () => runSync(server.api));

    expect(fileOn('b', SOURCE_A)?.size).toBe(1024);
    expect(fileOn('b', SOURCE_A)?.type).toBe('image/png');
    expect(await sourceNames('b')).toEqual(['7:shot']);
  });

  it('holds back a record whose file failed to upload, and sends both next time', async () => {
    const server = createFakeServer();
    const failsUpload: SyncApi = {
      ...server.api,
      uploadFile: async () => {
        throw new Error('upload dropped');
      },
    };
    await onDevice('a', () => addSourceWithFile(SOURCE_A));

    await expect(onDevice('a', () => runSync(failsUpload))).rejects.toThrow(
      'upload dropped',
    );
    expect(server.rows().size).toBe(0);

    await onDevice('a', () => runSync(server.api));
    expect(server.rows().has(SOURCE_A)).toBe(true);
    expect(server.bucket().has(SOURCE_A)).toBe(true);
  });

  it('pushes only records without waiting files when cloud storage is full', async () => {
    const server = createFakeServer();
    server.fillStorage();
    await onDevice('a', async () => {
      await addSourceWithFile(SOURCE_A);
      await getLibraryStore().putCollections([buildCollection(COLLECTION)]);
    });

    await expect(onDevice('a', () => runSync(server.api))).resolves.toBe(false);

    expect([...server.rows().keys()]).toEqual([COLLECTION]);
    expect(server.bucket().size).toBe(0);
  });

  it('uploads a compressed file under its new key, and the other device downloads it', async () => {
    const server = createFakeServer();
    await onDevice('a', () => addSourceWithFile(SOURCE_A, 1024));
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));

    const compressed = await onDevice('a', () =>
      compressOnDevice(SOURCE_A, 512),
    );
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));

    const key = compressed.storageKey ?? '';
    expect(key).not.toBe(SOURCE_A);
    expect(server.bucket().get(key)?.size).toBe(512);
    expect(server.rows().get(SOURCE_A)?.data).toMatchObject({
      storageKey: key,
      sizeBytes: 512,
    });
    expect(fileOn('b', key)?.size).toBe(512);
    expect(fileOn('a', SOURCE_A)).toBeUndefined();
  });

  it('uploads files of records that synced before files did, once', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync(server.api));
    const pushesBefore = server.pushes().length;

    media.files.set(
      `a/${SOURCE_A}`,
      new File([new Uint8Array(1024)], SOURCE_A),
    );
    await onDevice('a', () => runSync(server.api));
    await onDevice('a', () => runSync(server.api));

    expect(server.log().filter((entry) => entry.startsWith('upload'))).toEqual([
      `upload ${SOURCE_A}`,
    ]);
    expect(server.pushes()).toHaveLength(pushesBefore);
  });

  it('uploads nothing when an edit keeps the file', async () => {
    const server = createFakeServer();
    await onDevice('a', () => addSourceWithFile(SOURCE_A));
    await onDevice('a', () => runSync(server.api));

    await onDevice('a', () => updateSource(SOURCE_A, { name: 'Renamed' }));
    await onDevice('a', () => runSync(server.api));

    expect(server.log()).toEqual([
      `upload ${SOURCE_A}`,
      `push ${SOURCE_A}`,
      `push ${SOURCE_A}`,
    ]);
  });

  it('never pushes a source added while files upload before its own file', async () => {
    const server = createFakeServer();
    let added = false;
    const addsDuringUpload: SyncApi = {
      ...server.api,
      uploadFile: async (url, file) => {
        await server.api.uploadFile(url, file);
        if (added) return;
        added = true;
        await addSourceWithFile(SOURCE_B);
      },
    };
    await onDevice('a', () => addSourceWithFile(SOURCE_A));

    await onDevice('a', () => runSync(addsDuringUpload));
    expect(server.rows().has(SOURCE_B)).toBe(false);

    await onDevice('a', () => runSync(server.api));
    expect(server.bucket().has(SOURCE_B)).toBe(true);
    expect(server.rows().has(SOURCE_B)).toBe(true);
  });

  it('never pushes a compressed record before its smaller file', async () => {
    const server = createFakeServer();
    let compressed: Source | undefined;
    const compressesDuringUpload: SyncApi = {
      ...server.api,
      uploadFile: async (url, file) => {
        await server.api.uploadFile(url, file);
        compressed ??= await compressOnDevice(SOURCE_A, 512);
      },
    };
    await onDevice('a', () => addSourceWithFile(SOURCE_A, 1024));

    await onDevice('a', () => runSync(compressesDuringUpload));
    expect(server.rows().has(SOURCE_A)).toBe(false);

    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));
    const key = compressed?.storageKey ?? '';
    expect(server.rows().get(SOURCE_A)?.data).toMatchObject({
      storageKey: key,
      sizeBytes: 512,
    });
    expect(fileOn('b', key)?.size).toBe(512);
  });

  it('downloads a file that reached the cloud after its record', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));
    expect(fileOn('b', SOURCE_A)).toBeUndefined();

    media.files.set(
      `a/${SOURCE_A}`,
      new File([new Uint8Array(1024)], SOURCE_A),
    );
    await onDevice('a', () => runSync(server.api));
    await onDevice('b', () => runSync(server.api));

    expect(fileOn('b', SOURCE_A)?.size).toBe(1024);
  });

  it('still shows a record whose file the cloud never got', async () => {
    const server = createFakeServer();
    await onDevice('a', () =>
      getLibraryStore().putSources([buildSource(SOURCE_A)]),
    );
    await onDevice('a', () => runSync(server.api));

    await onDevice('b', () => runSync(server.api));

    expect(await sourceNames('b')).toEqual(['7:shot']);
    expect(fileOn('b', SOURCE_A)).toBeUndefined();
  });
});

describe('isFirstSync', () => {
  it('stays true until the device pulled once, then false even for an empty library', async () => {
    const server = createFakeServer();

    await onDevice('a', async () => {
      expect(await isFirstSync()).toBe(true);
      await runSync(server.api);
      expect(await isFirstSync()).toBe(false);
    });
  });

  it('stays true when the pull fails before its last page', async () => {
    const server = createFakeServer({ pageSize: 1 });
    await onDevice('a', async () => {
      await getLibraryStore().putSources([buildSource(SOURCE_A)]);
      await getLibraryStore().putSources([buildSource(SOURCE_B)]);
      await runSync(server.api);
    });
    let pages = 0;
    const failing: SyncApi = {
      ...server.api,
      listChanges: (since, anchor) => {
        pages += 1;
        return pages === 1
          ? server.api.listChanges(since, anchor)
          : Promise.reject(new Error('offline'));
      },
    };

    await onDevice('b', async () => {
      await expect(runSync(failing)).rejects.toThrow('offline');
      expect(await isFirstSync()).toBe(true);
    });
  });
});

describe('syncNow', () => {
  it('joins the run already going instead of starting a second one', async () => {
    const server = createFakeServer();

    await onDevice('a', () =>
      Promise.all([syncNow(server.api), syncNow(server.api)]),
    );

    expect(server.requests()).toBe(1);
  });

  it('pushes an edit saved after the running push had listed its records', async () => {
    const server = createFakeServer();
    const COLLECTION_B = '22222222-2222-4222-8222-222222222222';
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let pushStarted = () => {};
    const pushing = new Promise<void>((resolve) => {
      pushStarted = resolve;
    });
    const api: SyncApi = {
      ...server.api,
      push: async (changes) => {
        pushStarted();
        await held;
        return server.api.push(changes);
      },
    };

    await onDevice('a', async () => {
      await getLibraryStore().putCollections([buildCollection(COLLECTION)]);
      const first = syncNow(api);
      await pushing;
      await getLibraryStore().putCollections([buildCollection(COLLECTION_B)]);
      const again = syncAfterEdit(api);
      release();
      await Promise.all([first, again]);
    });

    expect([...server.rows().keys()].sort()).toEqual(
      [COLLECTION, COLLECTION_B].sort(),
    );
    expect(server.pushes().map((batch) => batch.map((c) => c.id))).toEqual([
      [COLLECTION],
      [COLLECTION_B],
    ]);
  });
});

describe('planPush', () => {
  const state: SyncState = {
    cursor: 5,
    files: new Set(),
    hasPulled: true,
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
