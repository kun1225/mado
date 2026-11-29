import type { Context } from 'hono';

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
  /** The version the device last saw, or null for a record the server never had. */
  baseVersion: number | null;
  data: SyncRecordData | null;
};

export type SyncPushResult =
  | { id: string; status: 'accepted'; version: number }
  | { id: string; status: 'rejected'; record: SyncRecord | null };

export type SyncChangesPage = {
  records: SyncRecord[];
  /** The highest version in this page, or `since` when the page is empty. */
  cursor: number;
  more: boolean;
};

export type SyncStore = {
  listChanges: (
    userId: string,
    since: number,
    limit: number,
  ) => Promise<SyncChangesPage>;
  /** One transaction. A change is accepted only when its baseVersion is the server's version. */
  push: (userId: string, changes: SyncChange[]) => Promise<SyncPushResult[]>;
};

export type SyncReadUserId = (context: Context) => Promise<string | undefined>;
