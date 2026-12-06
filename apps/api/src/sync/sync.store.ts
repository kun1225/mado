import { and, asc, eq, gt, sql } from 'drizzle-orm';

import { libraryRecord } from './sync.model.js';
import { trackFileUse } from './sync-file.store.js';
import type {
  SyncAnchor,
  SyncChange,
  SyncDatabase,
  SyncPushResult,
  SyncRecord,
  SyncStore,
} from './sync.type.js';

const RECORD_COLUMNS = {
  id: libraryRecord.id,
  kind: libraryRecord.kind,
  data: libraryRecord.data,
  version: libraryRecord.version,
};

export function createSyncStore(database: SyncDatabase): SyncStore {
  return {
    listChanges: async (userId, since, limit, anchor) => {
      if (anchor && (await isAnchorLost(database, userId, anchor))) {
        return { records: [], cursor: 0, more: false, reset: true };
      }
      const rows = await database
        .select(RECORD_COLUMNS)
        .from(libraryRecord)
        .where(
          and(
            eq(libraryRecord.userId, userId),
            gt(libraryRecord.version, since),
          ),
        )
        .orderBy(asc(libraryRecord.version))
        .limit(limit + 1);
      const records = rows.slice(0, limit);
      return {
        records,
        cursor: records.at(-1)?.version ?? since,
        more: rows.length > limit,
        reset: false,
      };
    },

    push: (userId, changes) =>
      database.transaction(async (tx) => {
        await lockUser(tx, userId);
        let results: SyncPushResult[] = [];
        for (const change of changes) {
          results = [...results, await applyChange(tx, userId, change)];
        }
        return results;
      }),
  };
}

// *** isAnchorLost ***
// Versions only go up and rows are never deleted, so on a healthy database the
// anchor has at least the version the device knows. A missing or older anchor
// means a restore or a branch, which new writes can't hide.
async function isAnchorLost(
  database: SyncDatabase,
  userId: string,
  anchor: SyncAnchor,
): Promise<boolean> {
  const current = await findRecord(database, userId, anchor.id);
  return !current || current.version < anchor.version;
}

// *** lockUser ***
// One push per user at a time, so versions commit in order. Without it, a
// device could pull version 11 while version 10 was still uncommitted, move
// its cursor past 10, and never see it.
async function lockUser(tx: SyncDatabase, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
}

// *** applyChange ***
async function applyChange(
  tx: SyncDatabase,
  userId: string,
  change: SyncChange,
): Promise<SyncPushResult> {
  const current = await findRecord(tx, userId, change.id);
  if ((current?.version ?? null) !== change.baseVersion) {
    return { id: change.id, status: 'rejected', record: current ?? null };
  }

  const [saved] = await tx
    .insert(libraryRecord)
    .values({
      userId,
      id: change.id,
      kind: change.kind,
      data: change.data,
      version: sql`nextval('library_record_version_seq')`,
    })
    // `excluded` reuses the version from values(). A second nextval would skip one.
    .onConflictDoUpdate({
      target: [libraryRecord.userId, libraryRecord.id],
      set: {
        kind: sql`excluded.kind`,
        data: sql`excluded.data`,
        version: sql`excluded.version`,
      },
    })
    .returning({ version: libraryRecord.version });
  if (!saved)
    throw new Error(`Saving sync record ${change.id} returned no row`);
  await trackFileUse(tx, userId, current?.data ?? null, change.data);
  return { id: change.id, status: 'accepted', version: saved.version };
}

// *** findRecord ***
async function findRecord(
  tx: SyncDatabase,
  userId: string,
  id: string,
): Promise<SyncRecord | undefined> {
  const [row] = await tx
    .select(RECORD_COLUMNS)
    .from(libraryRecord)
    .where(and(eq(libraryRecord.userId, userId), eq(libraryRecord.id, id)));
  return row;
}
