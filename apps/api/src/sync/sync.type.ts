import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { Context } from 'hono';

import type { AuthUserPlan } from '../auth/auth.type.js';

export type SyncDatabase = PgDatabase<
  PgQueryResultHKT,
  Record<string, unknown>
>;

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
  /** The database went back in time since the device last synced, so it must start over from 0. */
  reset: boolean;
};

/** The newest record a device knows, pulled or pushed, and its version then. */
export type SyncAnchor = { id: string; version: number };

export type SyncStore = {
  listChanges: (
    userId: string,
    since: number,
    limit: number,
    anchor?: SyncAnchor,
  ) => Promise<SyncChangesPage>;
  /** One transaction. A change is accepted only when its baseVersion is the server's version. */
  push: (userId: string, changes: SyncChange[]) => Promise<SyncPushResult[]>;
};

export type SyncUser = { id: string; plan: AuthUserPlan };

export type SyncReadUser = (context: Context) => Promise<SyncUser | undefined>;

/** A file the device wants to upload, as `/files/upload-urls` takes it. */
export type SyncFileUpload = { key: string; sizeBytes: number };

export type SyncStorageLimits = { maxTotalBytes: number; maxUserBytes: number };

export type SyncReserveResult = 'ok' | 'user-full' | 'total-full';

export type SyncUnusedFile = { userId: string; storageKey: string };

/** The bytes each user keeps in R2, counted in Postgres. */
export type SyncFileStore = {
  /** Counts the files against the limits, then records them. One transaction. */
  reserve: (
    userId: string,
    files: SyncFileUpload[],
    limits: SyncStorageLimits,
  ) => Promise<SyncReserveResult>;
  /** The keys of `keys` this user has stored. */
  listStored: (userId: string, keys: string[]) => Promise<string[]>;
  listUnused: (before: Date, limit: number) => Promise<SyncUnusedFile[]>;
  /** Only files still unused since before `before`, so one used again stays. */
  forget: (files: SyncUnusedFile[], before: Date) => Promise<void>;
};

/** Signs URLs for the R2 bucket. Object keys already carry the user's folder. */
export type SyncBucket = {
  signUpload: (objectKey: string, sizeBytes: number) => Promise<string>;
  signDownload: (objectKey: string) => Promise<string>;
  deleteObject: (objectKey: string) => Promise<void>;
};

export type SyncFiles = {
  fileStore: SyncFileStore;
  bucket: SyncBucket;
  limits: SyncStorageLimits;
};

export type SyncR2Config = {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  limits: SyncStorageLimits;
};
