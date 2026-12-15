import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { user } from '../auth/auth.model.js';

import { libraryRecord, storedFile } from './sync.model.js';
import { createSyncStore } from './sync.store.js';
import type { SyncChange } from './sync.type.js';
import { createSyncFileStore } from './sync-file.store.js';

const ALICE = 'alice';
const BOB = 'bob';
const SOURCE_ID = '7f0c8c59-6a3e-4c1e-9d6c-0a4c1e2b3d4f';
const LIMITS = { maxTotalBytes: 1000, maxUserBytes: 600 };

const sourceChange = (
  data: Record<string, unknown> | null,
  baseVersion: number | null = null,
): SyncChange => ({ id: SOURCE_ID, kind: 'source', baseVersion, data });

describe('createSyncFileStore', () => {
  let postgres: PGlite;
  let database: ReturnType<typeof drizzle>;
  let files: ReturnType<typeof createSyncFileStore>;
  let records: ReturnType<typeof createSyncStore>;

  beforeAll(async () => {
    postgres = new PGlite();
    database = drizzle(postgres);
    await migrate(database, {
      migrationsFolder: fileURLToPath(
        new URL('../../drizzle', import.meta.url),
      ),
    });
    files = createSyncFileStore(database);
    records = createSyncStore(database);
  }, 30_000);

  beforeEach(async () => {
    await database.delete(storedFile);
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

  const unusedAt = async (storageKey: string) => {
    const [row] = await database
      .select({ unusedAt: storedFile.unusedAt })
      .from(storedFile)
      .where(eq(storedFile.storageKey, storageKey));
    return row?.unusedAt;
  };

  describe('reserve', () => {
    it('records files that fit', async () => {
      expect(
        await files.reserve(ALICE, [{ key: 'a', sizeBytes: 100 }], LIMITS),
      ).toBe('ok');
      const rows = await database.select().from(storedFile);
      expect(rows).toEqual([
        { userId: ALICE, storageKey: 'a', sizeBytes: 100, unusedAt: null },
      ]);
    });

    it('refuses files past the user limit and records none of them', async () => {
      const result = await files.reserve(
        ALICE,
        [
          { key: 'a', sizeBytes: 400 },
          { key: 'b', sizeBytes: 300 },
        ],
        LIMITS,
      );
      expect(result).toBe('user-full');
      expect(await database.select().from(storedFile)).toEqual([]);
    });

    it('refuses files past the limit for everyone together', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 600 }], LIMITS);
      expect(
        await files.reserve(BOB, [{ key: 'b', sizeBytes: 500 }], LIMITS),
      ).toBe('total-full');
    });

    it('counts a file uploaded again by how much it grew', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 500 }], LIMITS);
      expect(
        await files.reserve(ALICE, [{ key: 'a', sizeBytes: 550 }], LIMITS),
      ).toBe('ok');
      const [row] = await database.select().from(storedFile);
      expect(row?.sizeBytes).toBe(550);
    });

    // Signing a smaller size proves nothing was uploaded. Lowering the count
    // then would let a user store any amount by asking and never uploading.
    it('never lowers the count when a smaller size is signed', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 500 }], LIMITS);
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 1 }], LIMITS);
      expect(
        await files.reserve(ALICE, [{ key: 'b', sizeBytes: 200 }], LIMITS),
      ).toBe('user-full');
    });
  });

  describe('listStored', () => {
    it('returns only the keys this user has stored', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 10 }], LIMITS);
      await files.reserve(BOB, [{ key: 'b', sizeBytes: 10 }], LIMITS);

      expect(await files.listStored(ALICE, ['a', 'b', 'c'])).toEqual(['a']);
    });
  });

  describe('file use through sync pushes', () => {
    it('marks a replaced file unused and keeps the new one in use', async () => {
      await files.reserve(
        ALICE,
        [
          { key: 'old', sizeBytes: 10 },
          { key: 'new', sizeBytes: 10 },
        ],
        LIMITS,
      );
      const [first] = await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: 'old' }),
      ]);
      const version = first?.status === 'accepted' ? first.version : null;
      await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: 'new' }, version),
      ]);

      expect(await unusedAt('old')).toBeInstanceOf(Date);
      expect(await unusedAt('new')).toBeNull();
    });

    it('marks every font face file unused when the record becomes a tombstone', async () => {
      await files.reserve(
        ALICE,
        [
          { key: 'face-1', sizeBytes: 10 },
          { key: 'face-2', sizeBytes: 10 },
        ],
        LIMITS,
      );
      const font = {
        id: SOURCE_ID,
        storageKey: null,
        font: { faces: [{ storageKey: 'face-1' }, { storageKey: 'face-2' }] },
      };
      const [first] = await records.push(ALICE, [sourceChange(font)]);
      const version = first?.status === 'accepted' ? first.version : null;
      await records.push(ALICE, [sourceChange(null, version)]);

      expect(await unusedAt('face-1')).toBeInstanceOf(Date);
      expect(await unusedAt('face-2')).toBeInstanceOf(Date);
    });

    it('marks a file in use again when a record uses it again', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 10 }], LIMITS);
      const [first] = await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: 'a' }),
      ]);
      const v1 = first?.status === 'accepted' ? first.version : null;
      const [second] = await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: null }, v1),
      ]);
      const v2 = second?.status === 'accepted' ? second.version : null;
      await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: 'a' }, v2),
      ]);

      expect(await unusedAt('a')).toBeNull();
    });

    // The route checks only the fields every client relies on, so `font` can
    // hold anything. A bad one must not fail the other changes in the push.
    it.each([
      ['faces that are not a list', { faces: 'bad' }],
      ['a face that is null', { faces: [null] }],
      ['a font that is a string', 'bad'],
    ])('accepts a source whose font has %s', async (_, font) => {
      const [result] = await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: 'a', font }),
      ]);
      expect(result?.status).toBe('accepted');
    });

    it('leaves files alone when a push is rejected', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 10 }], LIMITS);
      await records.push(ALICE, [
        sourceChange({ id: SOURCE_ID, storageKey: 'a' }),
      ]);
      await records.push(ALICE, [sourceChange(null, 999)]);

      expect(await unusedAt('a')).toBeNull();
    });
  });

  describe('listUnused and forget', () => {
    it('lists only files unused since before the cutoff, then forgets them', async () => {
      await files.reserve(
        ALICE,
        [
          { key: 'old', sizeBytes: 10 },
          { key: 'recent', sizeBytes: 10 },
          { key: 'used', sizeBytes: 10 },
        ],
        LIMITS,
      );
      await database
        .update(storedFile)
        .set({ unusedAt: new Date('2026-01-01T00:00:00Z') })
        .where(eq(storedFile.storageKey, 'old'));
      await database
        .update(storedFile)
        .set({ unusedAt: new Date('2026-12-01T00:00:00Z') })
        .where(eq(storedFile.storageKey, 'recent'));

      const unused = await files.listUnused(
        new Date('2026-11-01T00:00:00Z'),
        10,
      );
      expect(unused).toEqual([{ userId: ALICE, storageKey: 'old' }]);

      await files.forget(unused, new Date('2026-11-01T00:00:00Z'));
      const keys = (await database.select().from(storedFile)).map(
        (row) => row.storageKey,
      );
      expect(keys.sort()).toEqual(['recent', 'used']);
    });

    it('keeps a file that is being uploaded again', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 10 }], LIMITS);
      await database
        .update(storedFile)
        .set({ unusedAt: new Date('2026-01-01T00:00:00Z') });

      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 10 }], LIMITS);

      expect(
        await files.listUnused(new Date('2026-11-01T00:00:00Z'), 10),
      ).toEqual([]);
    });

    it('keeps a file that a record used again after it was listed', async () => {
      await files.reserve(ALICE, [{ key: 'a', sizeBytes: 10 }], LIMITS);
      const unused = [{ userId: ALICE, storageKey: 'a' }];

      await files.forget(unused, new Date('2026-11-01T00:00:00Z'));

      expect(await database.select().from(storedFile)).toHaveLength(1);
    });
  });
});
