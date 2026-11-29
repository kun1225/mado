// The wire types mirror apps/api/src/sync/sync.type.ts.

export type SyncKind = 'source' | 'collection';

export type SyncRecordData = Record<string, unknown>;

export type SyncRecord = {
  id: string;
  kind: SyncKind;
  /** null is a tombstone: the record was deleted for good. */
  data: SyncRecordData | null;
  version: number;
};

export type SyncChange = {
  id: string;
  kind: SyncKind;
  /** The version this device last saw, or null for a record the server never had. */
  baseVersion: number | null;
  data: SyncRecordData | null;
};

export type SyncPushResult =
  | { id: string; status: 'accepted'; version: number }
  | { id: string; status: 'rejected'; record: SyncRecord | null };

export type SyncChangesPage = {
  records: SyncRecord[];
  cursor: number;
  more: boolean;
};

export type SyncApi = {
  listChanges: (since: number) => Promise<SyncChangesPage>;
  push: (changes: SyncChange[]) => Promise<SyncPushResult[]>;
};

/** What this device knew about one record at its last sync. */
export type SyncSeenRecord = {
  kind: SyncKind;
  version: number;
  hash: string;
};

export type SyncState = {
  /** The highest version this device has pulled. */
  cursor: number;
  /** By id, only records that exist on the server. A tombstone drops its entry. */
  records: Map<string, SyncSeenRecord>;
};

export type SyncLocalRecord = {
  id: string;
  kind: SyncKind;
  data: SyncRecordData;
  hash: string;
};

/** A change plus the local hash it was made from, which is saved once the server accepts it. */
export type SyncPlannedChange = SyncChange & { hash: string | null };
