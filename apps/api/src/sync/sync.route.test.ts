import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';

import type { AuthUserPlan } from '../auth/auth.type.js';

import { createSyncRouter } from './sync.route.js';
import type {
  SyncAnchor,
  SyncChange,
  SyncFiles,
  SyncFileUpload,
  SyncReserveResult,
  SyncStore,
} from './sync.type.js';

const USER = 'user-1';
const SOURCE_ID = '7f0c8c59-6a3e-4c1e-9d6c-0a4c1e2b3d4f';
const COLLECTION_ID = '2b1e4c3d-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const TIME = '2026-11-28T00:00:00.000Z';

const sourceData = {
  id: SOURCE_ID,
  name: 'Poster',
  kind: 'image',
  collectionIds: [COLLECTION_ID],
  tags: ['style:minimal'],
  palette: ['#ffffff'],
  createdAt: TIME,
  updatedAt: TIME,
  deletedAt: null,
};

const collectionData = {
  id: COLLECTION_ID,
  name: 'Moodboard',
  parentId: null,
  color: null,
  createdAt: TIME,
  updatedAt: TIME,
  deletedAt: null,
};

describe('sync routes', () => {
  let app: Hono;
  let signedIn: boolean;
  let plan: AuthUserPlan;
  let pushed: { userId: string; changes: SyncChange[] }[];
  let listed: {
    userId: string;
    since: number;
    limit: number;
    anchor?: SyncAnchor;
  }[];

  beforeEach(() => {
    signedIn = true;
    plan = 'paid';
    pushed = [];
    listed = [];
    const syncStore: SyncStore = {
      listChanges: async (userId, since, limit, anchor) => {
        listed = [...listed, { userId, since, limit, anchor }];
        return { records: [], cursor: since, more: false, reset: false };
      },
      push: async (userId, changes) => {
        pushed = [...pushed, { userId, changes }];
        return changes.map((change) => ({
          id: change.id,
          status: 'accepted' as const,
          version: 1,
        }));
      },
    };
    app = new Hono().route(
      '/sync',
      createSyncRouter({
        syncStore,
        readUser: async () => (signedIn ? { id: USER, plan } : undefined),
      }),
    );
  });

  const ACCOUNT: Record<string, string> = { 'x-mado-account': USER };

  const listChanges = (query = '', headers = ACCOUNT) =>
    app.request(`/sync/changes${query}`, { headers });

  const push = (body: unknown, headers = ACCOUNT) =>
    app.request('/sync/push', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('answers 401 without a session', async () => {
    signedIn = false;
    expect((await listChanges()).status).toBe(401);
    expect((await push({ changes: [] })).status).toBe(401);
  });

  it('answers 403 to a free account and touches no records', async () => {
    plan = 'free';
    const changes = [
      { id: SOURCE_ID, kind: 'source', baseVersion: null, data: sourceData },
    ];

    const listing = await listChanges();
    expect(listing.status).toBe(403);
    expect(await listing.json()).toEqual({ error: 'paid-plan-required' });
    expect((await push({ changes })).status).toBe(403);
    expect(listed).toEqual([]);
    expect(pushed).toEqual([]);
  });

  it.each<Record<string, string>>([{}, { 'x-mado-account': 'someone-else' }])(
    'answers 409 when the account header is not the signed-in user: %o',
    async (headers) => {
      const changes = [
        { id: SOURCE_ID, kind: 'source', baseVersion: null, data: sourceData },
      ];
      expect((await listChanges('', headers)).status).toBe(409);
      expect((await push({ changes }, headers)).status).toBe(409);
      expect(listed).toEqual([]);
      expect(pushed).toEqual([]);
    },
  );

  it('lists changes for the signed-in user from since', async () => {
    const response = await listChanges('?since=7');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      records: [],
      cursor: 7,
      more: false,
      reset: false,
    });
    expect(listed).toEqual([
      { userId: USER, since: 7, limit: 500, anchor: undefined },
    ]);
  });

  it('passes the anchor on, so the store can tell a restore', async () => {
    await listChanges(`?since=7&anchor=${SOURCE_ID}&anchorVersion=9`);
    expect(listed[0]?.anchor).toEqual({ id: SOURCE_ID, version: 9 });
  });

  it.each([
    ['an anchor that is not a record id', '&anchor=nope&anchorVersion=9'],
    ['an anchor without a version', `&anchor=${SOURCE_ID}`],
    ['a version without an anchor', '&anchorVersion=9'],
  ])('rejects %s', async (_, query) => {
    const response = await listChanges(`?since=7${query}`);
    expect(response.status).toBe(400);
    expect(listed).toEqual([]);
  });

  it('starts from 0 when since is missing', async () => {
    await listChanges();
    expect(listed[0]?.since).toBe(0);
  });

  it.each(['-1', '1.5', 'abc'])('rejects since=%s', async (since) => {
    const response = await listChanges(`?since=${since}`);
    expect(response.status).toBe(400);
  });

  it('pushes valid sources, collections and tombstones, unknown fields kept', async () => {
    const changes = [
      { id: SOURCE_ID, kind: 'source', baseVersion: null, data: sourceData },
      {
        id: COLLECTION_ID,
        kind: 'collection',
        baseVersion: 3,
        data: collectionData,
      },
      { id: SOURCE_ID, kind: 'source', baseVersion: 4, data: null },
    ];
    const response = await push({ changes });

    expect(response.status).toBe(200);
    expect(pushed).toEqual([{ userId: USER, changes }]);
    expect(await response.json()).toEqual({
      results: changes.map((change) => ({
        id: change.id,
        status: 'accepted',
        version: 1,
      })),
    });
  });

  it.each([
    ['no changes list', {}],
    [
      'an unknown kind',
      {
        changes: [
          { id: SOURCE_ID, kind: 'canvas', baseVersion: null, data: null },
        ],
      },
    ],
    [
      'data whose id is not the change id',
      {
        changes: [
          {
            id: COLLECTION_ID,
            kind: 'source',
            baseVersion: null,
            data: sourceData,
          },
        ],
      },
    ],
    [
      'a source without tags',
      {
        changes: [
          {
            id: SOURCE_ID,
            kind: 'source',
            baseVersion: null,
            data: { ...sourceData, tags: undefined },
          },
        ],
      },
    ],
    [
      'a collection with a bad parentId',
      {
        changes: [
          {
            id: COLLECTION_ID,
            kind: 'collection',
            baseVersion: null,
            data: { ...collectionData, parentId: 'root' },
          },
        ],
      },
    ],
    [
      'a version of 0',
      {
        changes: [
          { id: SOURCE_ID, kind: 'source', baseVersion: 0, data: sourceData },
        ],
      },
    ],
    [
      'more than 500 changes',
      {
        changes: Array.from({ length: 501 }, () => ({
          id: SOURCE_ID,
          kind: 'source',
          baseVersion: 1,
          data: null,
        })),
      },
    ],
  ])('rejects %s with 400 and saves nothing', async (_, body) => {
    const response = await push(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'invalid-sync' });
    expect(pushed).toEqual([]);
  });

  // Zod keeps an issue for every bad item, so 4 MB of them took 30 s and 2 GB.
  it.each([
    ['changes', (bad: unknown[]) => bad],
    [
      'collectionIds',
      (bad: unknown[]) => [
        {
          id: SOURCE_ID,
          kind: 'source',
          baseVersion: null,
          data: { ...sourceData, collectionIds: bad },
        },
      ],
    ],
  ])('rejects a huge list of bad %s quickly', async (_, toChanges) => {
    const changes = toChanges(Array.from({ length: 1_000_000 }, () => ({})));
    const start = performance.now();
    expect((await push({ changes })).status).toBe(400);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

const MISSING_KEY = 'never-uploaded';

describe('sync file routes', () => {
  let app: Hono;
  let signedIn: boolean;
  let plan: AuthUserPlan;
  let reserveResult: SyncReserveResult;
  let reserved: { userId: string; files: SyncFileUpload[] }[];
  let signed: string[];

  beforeEach(() => {
    signedIn = true;
    plan = 'paid';
    reserveResult = 'ok';
    reserved = [];
    signed = [];
    const files: SyncFiles = {
      limits: { maxTotalBytes: 100, maxUserBytes: 50 },
      fileStore: {
        reserve: async (userId, uploads) => {
          reserved = [...reserved, { userId, files: uploads }];
          return reserveResult;
        },
        listStored: async (_, keys) =>
          keys.filter((key) => key !== MISSING_KEY),
        listUnused: async () => [],
        forget: async () => undefined,
      },
      bucket: {
        signUpload: async (objectKey, sizeBytes) => {
          signed = [...signed, `PUT ${objectKey} ${sizeBytes}`];
          return `https://r2.test/${objectKey}?put`;
        },
        signDownload: async (objectKey) => {
          signed = [...signed, `GET ${objectKey}`];
          return `https://r2.test/${objectKey}?get`;
        },
        deleteObject: async () => undefined,
      },
    };
    const syncStore: SyncStore = {
      listChanges: async () => ({
        records: [],
        cursor: 0,
        more: false,
        reset: false,
      }),
      push: async () => [],
    };
    app = new Hono().route(
      '/sync',
      createSyncRouter({
        syncStore,
        files,
        readUser: async () => (signedIn ? { id: USER, plan } : undefined),
      }),
    );
  });

  const post = (
    path: string,
    body: unknown,
    headers: Record<string, string> = { 'x-mado-account': USER },
  ) =>
    app.request(`/sync/files/${path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('signs uploads under the signed-in user, locked to each size', async () => {
    const response = await post('upload-urls', {
      files: [{ key: SOURCE_ID, sizeBytes: 12 }],
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      urls: [
        {
          key: SOURCE_ID,
          url: `https://r2.test/users/${USER}/${SOURCE_ID}?put`,
        },
      ],
    });
    expect(reserved).toEqual([
      { userId: USER, files: [{ key: SOURCE_ID, sizeBytes: 12 }] },
    ]);
    expect(signed).toEqual([`PUT users/${USER}/${SOURCE_ID} 12`]);
  });

  it.each(['user-full', 'total-full'] as const)(
    'answers 507 storage-full and signs nothing when %s',
    async (result) => {
      reserveResult = result;
      const response = await post('upload-urls', {
        files: [{ key: SOURCE_ID, sizeBytes: 12 }],
      });
      expect(response.status).toBe(507);
      expect(await response.json()).toMatchObject({ error: 'storage-full' });
      expect(signed).toEqual([]);
    },
  );

  it('signs downloads under the signed-in user', async () => {
    const response = await post('download-urls', { keys: [SOURCE_ID] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      urls: [
        {
          key: SOURCE_ID,
          url: `https://r2.test/users/${USER}/${SOURCE_ID}?get`,
        },
      ],
    });
  });

  it('signs downloads only for files the cloud has', async () => {
    const response = await post('download-urls', {
      keys: [SOURCE_ID, MISSING_KEY],
    });
    expect((await response.json()) as unknown).toEqual({
      urls: [
        {
          key: SOURCE_ID,
          url: `https://r2.test/users/${USER}/${SOURCE_ID}?get`,
        },
      ],
    });
  });

  it('answers 403 to a free account and signs nothing', async () => {
    plan = 'free';
    const upload = await post('upload-urls', {
      files: [{ key: SOURCE_ID, sizeBytes: 10 }],
    });
    expect(upload.status).toBe(403);
    expect((await post('download-urls', { keys: [SOURCE_ID] })).status).toBe(
      403,
    );
    expect(reserved).toEqual([]);
    expect(signed).toEqual([]);
  });

  it('answers 401 without a session and 409 for another account', async () => {
    signedIn = false;
    expect((await post('download-urls', { keys: [SOURCE_ID] })).status).toBe(
      401,
    );
    signedIn = true;
    const other = await post(
      'download-urls',
      { keys: [SOURCE_ID] },
      { 'x-mado-account': 'someone-else' },
    );
    expect(other.status).toBe(409);
    expect(signed).toEqual([]);
  });

  it.each([
    [
      'a key with a slash',
      'upload-urls',
      { files: [{ key: '../x', sizeBytes: 1 }] },
    ],
    ['an empty file', 'upload-urls', { files: [{ key: 'a', sizeBytes: 0 }] }],
    [
      'a file over 512 MB',
      'upload-urls',
      { files: [{ key: 'a', sizeBytes: 512 * 1024 * 1024 + 1 }] },
    ],
    [
      'more than 100 uploads',
      'upload-urls',
      {
        files: Array.from({ length: 101 }, () => ({ key: 'a', sizeBytes: 1 })),
      },
    ],
    [
      'the same key twice',
      'upload-urls',
      {
        files: [
          { key: 'a', sizeBytes: 1 },
          { key: 'a', sizeBytes: 2 },
        ],
      },
    ],
    ['a key with a slash', 'download-urls', { keys: ['users/bob/a'] }],
    [
      'more than 100 downloads',
      'download-urls',
      { keys: Array.from({ length: 101 }, () => 'a') },
    ],
  ])('rejects %s on %s with 400', async (_, path, body) => {
    const response = await post(path, body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'invalid-sync' });
    expect(reserved).toEqual([]);
    expect(signed).toEqual([]);
  });
});
