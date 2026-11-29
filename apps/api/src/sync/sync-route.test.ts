import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';

import type { SyncChange, SyncStore } from './sync.type.js';
import { createSyncRouter } from './sync-route.js';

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
  let pushed: { userId: string; changes: SyncChange[] }[];
  let listed: { userId: string; since: number; limit: number }[];

  beforeEach(() => {
    signedIn = true;
    pushed = [];
    listed = [];
    const syncStore: SyncStore = {
      listChanges: async (userId, since, limit) => {
        listed = [...listed, { userId, since, limit }];
        return { records: [], cursor: since, more: false };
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
        readUserId: async () => (signedIn ? USER : undefined),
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
    });
    expect(listed).toEqual([{ userId: USER, since: 7, limit: 500 }]);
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
});
