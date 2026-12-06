import { and, eq, inArray, isNotNull, lt, sql, sum } from 'drizzle-orm';

import { storedFile } from './sync.model.js';
import type {
  SyncDatabase,
  SyncFileStore,
  SyncFileUpload,
  SyncRecordData,
  SyncStorageLimits,
  SyncUnusedFile,
} from './sync.type.js';

export function createSyncFileStore(database: SyncDatabase): SyncFileStore {
  return {
    reserve: (userId, files, limits) =>
      database.transaction(async (tx) => {
        // One lock for every user, because the total limit sums all of them.
        // Two reserves at once could otherwise both slip under it.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext('stored_file'))`,
        );
        const result = await checkLimits(tx, userId, files, limits);
        if (result !== 'ok') return result;
        await recordFiles(tx, userId, files);
        return 'ok';
      }),

    listStored: async (userId, keys) => {
      if (keys.length === 0) return [];
      const rows = await database
        .select({ key: storedFile.storageKey })
        .from(storedFile)
        .where(
          and(
            eq(storedFile.userId, userId),
            inArray(storedFile.storageKey, keys),
          ),
        );
      return rows.map((row) => row.key);
    },

    listUnused: (before, limit) =>
      database
        .select({
          userId: storedFile.userId,
          storageKey: storedFile.storageKey,
        })
        .from(storedFile)
        .where(
          and(isNotNull(storedFile.unusedAt), lt(storedFile.unusedAt, before)),
        )
        .limit(limit),

    forget: async (files, before) => {
      for (const file of files) await forgetFile(database, file, before);
    },
  };
}

// *** checkLimits ***
// A file uploaded again replaces its old bytes, so only growth counts. A smaller
// size never lowers the count: signing it proves nothing was uploaded.
async function checkLimits(
  tx: SyncDatabase,
  userId: string,
  files: SyncFileUpload[],
  limits: SyncStorageLimits,
) {
  const existing = await tx
    .select({ key: storedFile.storageKey, sizeBytes: storedFile.sizeBytes })
    .from(storedFile)
    .where(
      and(
        eq(storedFile.userId, userId),
        inArray(
          storedFile.storageKey,
          files.map((file) => file.key),
        ),
      ),
    );
  const oldSizes = new Map(existing.map((row) => [row.key, row.sizeBytes]));
  const added = files.reduce(
    (total, file) =>
      total + Math.max(0, file.sizeBytes - (oldSizes.get(file.key) ?? 0)),
    0,
  );
  const userBytes = await sumBytes(tx, userId);
  if (userBytes + added > limits.maxUserBytes) return 'user-full';
  const totalBytes = await sumBytes(tx);
  if (totalBytes + added > limits.maxTotalBytes) return 'total-full';
  return 'ok';
}

// *** sumBytes ***
async function sumBytes(tx: SyncDatabase, userId?: string): Promise<number> {
  const [row] = await tx
    .select({ bytes: sum(storedFile.sizeBytes) })
    .from(storedFile)
    .where(userId === undefined ? undefined : eq(storedFile.userId, userId));
  return Number(row?.bytes ?? 0);
}

// *** recordFiles ***
async function recordFiles(
  tx: SyncDatabase,
  userId: string,
  files: SyncFileUpload[],
) {
  if (files.length === 0) return;
  await tx
    .insert(storedFile)
    .values(
      files.map((file) => ({
        userId,
        storageKey: file.key,
        sizeBytes: file.sizeBytes,
      })),
    )
    .onConflictDoUpdate({
      target: [storedFile.userId, storedFile.storageKey],
      set: {
        sizeBytes: sql`greatest(${storedFile.sizeBytes}, excluded.size_bytes)`,
      },
    });
}

// *** forgetFile ***
async function forgetFile(
  database: SyncDatabase,
  file: SyncUnusedFile,
  before: Date,
) {
  await database
    .delete(storedFile)
    .where(
      and(
        eq(storedFile.userId, file.userId),
        eq(storedFile.storageKey, file.storageKey),
        isNotNull(storedFile.unusedAt),
        lt(storedFile.unusedAt, before),
      ),
    );
}

// *** trackFileUse ***
/**
 * Called inside a sync push. A file the old record used and the new one does
 * not is marked unused, and the cleanup job deletes it 30 days later.
 */
export async function trackFileUse(
  tx: SyncDatabase,
  userId: string,
  before: SyncRecordData | null,
  after: SyncRecordData | null,
) {
  const used = toFileKeys(after);
  const dropped = toFileKeys(before).filter((key) => !used.includes(key));
  if (dropped.length > 0) {
    await tx
      .update(storedFile)
      .set({ unusedAt: new Date() })
      .where(
        and(
          eq(storedFile.userId, userId),
          inArray(storedFile.storageKey, dropped),
        ),
      );
  }
  if (used.length > 0) {
    await tx
      .update(storedFile)
      .set({ unusedAt: null })
      .where(
        and(
          eq(storedFile.userId, userId),
          inArray(storedFile.storageKey, used),
          isNotNull(storedFile.unusedAt),
        ),
      );
  }
}

// *** toFileKeys ***
// A source keeps its main file in `storageKey` and a font one file per face.
// The route doesn't check `font`, so a bad shape gives no keys instead of an error.
function toFileKeys(data: SyncRecordData | null): string[] {
  if (!data) return [];
  const main = typeof data.storageKey === 'string' ? [data.storageKey] : [];
  const faces: unknown = (data.font as { faces?: unknown } | null)?.faces;
  const faceKeys = Array.isArray(faces)
    ? faces.flatMap((face: unknown) => {
        const key = (face as { storageKey?: unknown } | null)?.storageKey;
        return typeof key === 'string' ? [key] : [];
      })
    : [];
  return [...main, ...faceKeys];
}
