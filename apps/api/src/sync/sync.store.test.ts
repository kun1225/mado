import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { user } from '../auth/auth.model.js';

import { libraryRecord } from './sync.model.js';
import { createSyncStore } from './sync.store.js';
import type { SyncChange } from './sync.type.js';

const ALICE = 'alice';
const BOB = 'bob';
const SOURCE_ID = '7f0c8c59-6a3e-4c1e-9d6c-0a4c1e2b3d4f';
const OTHER_ID = '2b1e4c3d-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

const newChange = (overrides: Partial<SyncChange> = {}): SyncChange => ({
  id: SOURCE_ID,
  kind: 'source',
  baseVersion: null,
  data: { id: SOURCE_ID, name: 'Poster' },
  ...overrides,
});

describe('createSyncStore', () => {
  let postgres: PGlite;
  let database: ReturnType<typeof drizzle>;
  let store: ReturnType<typeof createSyncStore>;

  beforeAll(async () => {
    postgres = new PGlite();
    database = drizzle(postgres);
    await migrate(database, {
      migrationsFolder: fileURLToPath(
        new URL('../../drizzle', import.meta.url),
      ),
    });
    store = createSyncStore(database);
  }, 30_000);

  beforeEach(async () => {
    await database.delete(libraryRecord);
    await database.delete(user);
    await database.insert(user).values(
      [ALICE, BOB].map((id) => ({
        id,
        name: id,
        email: `${id}@example.com`,
        emailVerified: true,
      })),
    );
  });

  afterAll(async () => {
    await postgres.close();
  });

  it('accepts a new record and gives it a version', async () => {
    const [result] = await store.push(ALICE, [newChange()]);
    expect(result).toEqual({
      id: SOURCE_ID,
      status: 'accepted',
      version: expect.any(Number),
    });
  });

  it('rejects a stale baseVersion with the server record and changes nothing', async () => {
    const [first] = await store.push(ALICE, [newChange()]);
    const version = first?.status === 'accepted' ? first.version : -1;
    await store.push(ALICE, [
      newChange({ baseVersion: version, data: { id: SOURCE_ID, name: 'B' } }),
    ]);

    const [stale] = await store.push(ALICE, [
      newChange({ baseVersion: version, data: { id: SOURCE_ID, name: 'C' } }),
    ]);

    expect(stale).toEqual({
      id: SOURCE_ID,
      status: 'rejected',
      record: {
        id: SOURCE_ID,
        kind: 'source',
        data: { id: SOURCE_ID, name: 'B' },
        version: expect.any(Number),
      },
    });
    const { records } = await store.listChanges(ALICE, 0, 10);
    expect(records.map((record) => record.data)).toEqual([
      { id: SOURCE_ID, name: 'B' },
    ]);
  });

  it('uses one version per accepted write, also for an update', async () => {
    const [created] = await store.push(ALICE, [newChange()]);
    const version = created?.status === 'accepted' ? created.version : -1;
    const [updated] = await store.push(ALICE, [
      newChange({ baseVersion: version, data: { id: SOURCE_ID, name: 'B' } }),
    ]);
    const [other] = await store.push(ALICE, [
      newChange({ id: OTHER_ID, data: { id: OTHER_ID, name: 'Logo' } }),
    ]);

    expect(updated).toMatchObject({ version: version + 1 });
    expect(other).toMatchObject({ version: version + 2 });
  });

  it('leaves the same rows when one push is sent twice', async () => {
    await store.push(ALICE, [newChange()]);
    const [again] = await store.push(ALICE, [newChange()]);

    expect(again?.status).toBe('rejected');
    const { records } = await store.listChanges(ALICE, 0, 10);
    expect(records).toHaveLength(1);
  });

  it('lists only newer records, in version order, a page at a time', async () => {
    await store.push(ALICE, [newChange()]);
    const { cursor } = await store.listChanges(ALICE, 0, 10);
    await store.push(ALICE, [
      newChange({ id: OTHER_ID, data: { id: OTHER_ID, name: 'Logo' } }),
    ]);

    expect(
      (await store.listChanges(ALICE, cursor, 10)).records.map((r) => r.id),
    ).toEqual([OTHER_ID]);

    const firstPage = await store.listChanges(ALICE, 0, 1);
    expect(firstPage).toMatchObject({ more: true, cursor });
    expect(firstPage.records.map((record) => record.id)).toEqual([SOURCE_ID]);
    const lastPage = await store.listChanges(ALICE, firstPage.cursor, 1);
    expect(lastPage.more).toBe(false);
    expect(lastPage.records.map((record) => record.id)).toEqual([OTHER_ID]);
  });

  it('keeps the cursor where it was when nothing is newer', async () => {
    expect(await store.listChanges(ALICE, 42, 10)).toEqual({
      records: [],
      cursor: 42,
      more: false,
      reset: false,
    });
  });

  describe('the anchor: the newest record the device knows', () => {
    it('lists as usual while the anchor still has that version', async () => {
      const [created] = await store.push(ALICE, [newChange()]);
      const version = created?.status === 'accepted' ? created.version : -1;

      const page = await store.listChanges(ALICE, 0, 10, {
        id: SOURCE_ID,
        version,
      });

      expect(page.reset).toBe(false);
      expect(page.records.map((record) => record.id)).toEqual([SOURCE_ID]);
    });

    it('lists as usual after the anchor changed again', async () => {
      const [created] = await store.push(ALICE, [newChange()]);
      const version = created?.status === 'accepted' ? created.version : -1;
      await store.push(ALICE, [newChange({ baseVersion: version })]);

      const page = await store.listChanges(ALICE, version, 10, {
        id: SOURCE_ID,
        version,
      });

      expect(page.reset).toBe(false);
    });

    // Versions only go up and rows are never deleted, so a missing anchor or
    // an older one means the database went back in time (a restore, a branch).
    // New writes since then can't hide it, unlike comparing with the newest version.
    it.each([
      ['is gone', OTHER_ID],
      ['is older than the device knows', SOURCE_ID],
    ])(
      'asks the device to start over when the anchor %s',
      async (_, anchorId) => {
        const [created] = await store.push(ALICE, [newChange()]);
        const version = created?.status === 'accepted' ? created.version : -1;

        expect(
          await store.listChanges(ALICE, 0, 10, {
            id: anchorId,
            version: version + 5,
          }),
        ).toEqual({ records: [], cursor: 0, more: false, reset: true });
      },
    );

    it('never reads the anchor from another user', async () => {
      const [created] = await store.push(BOB, [newChange()]);
      const version = created?.status === 'accepted' ? created.version : -1;

      const page = await store.listChanges(ALICE, 0, 10, {
        id: SOURCE_ID,
        version,
      });

      expect(page.reset).toBe(true);
    });
  });

  it('returns a tombstone like any other record', async () => {
    const [created] = await store.push(ALICE, [newChange()]);
    const version = created?.status === 'accepted' ? created.version : -1;
    await store.push(ALICE, [newChange({ baseVersion: version, data: null })]);

    const { records } = await store.listChanges(ALICE, version, 10);
    expect(records).toEqual([
      {
        id: SOURCE_ID,
        kind: 'source',
        data: null,
        version: expect.any(Number),
      },
    ]);
  });

  it('never shows one user the records of another', async () => {
    await store.push(ALICE, [newChange()]);

    expect((await store.listChanges(BOB, 0, 10)).records).toEqual([]);
    const [bobs] = await store.push(BOB, [newChange()]);
    expect(bobs?.status).toBe('accepted');
  });
});
