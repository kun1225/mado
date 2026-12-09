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

/** The newest record this device knows, pulled or pushed, and its version then (D24). */
export type SyncAnchor = { id: string; version: number };

export type SyncChangesPage = {
  records: SyncRecord[];
  cursor: number;
  more: boolean;
  /** The server went back in time since this device last synced, so start over (D24). */
  reset: boolean;
};

export type SyncFileUpload = { key: string; sizeBytes: number };

export type SyncSignedUrl = { key: string; url: string };

export type SyncApi = {
  listChanges: (
    since: number,
    anchor: SyncAnchor | null,
  ) => Promise<SyncChangesPage>;
  push: (changes: SyncChange[]) => Promise<SyncPushResult[]>;
  /** `storage-full` when the upload would pass a cloud storage limit. */
  signUploads: (
    files: SyncFileUpload[],
  ) => Promise<SyncSignedUrl[] | 'storage-full'>;
  signDownloads: (keys: string[]) => Promise<SyncSignedUrl[]>;
  uploadFile: (url: string, file: Blob) => Promise<void>;
  /** null when the cloud has no such file. */
  downloadFile: (url: string) => Promise<Blob | null>;
};

/** One stored file of a source: its main file, thumbnail or a font style. */
export type SyncFile = { key: string; sizeBytes: number; mimeType: string };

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
  /** `<storageKey>:<sizeBytes>` of each file known to be in R2. */
  files: Set<string>;
  /** True once this device pulled every page, so an empty library here is really empty. */
  hasPulled: boolean;
};

export type SyncLocalRecord = {
  id: string;
  kind: SyncKind;
  data: SyncRecordData;
  hash: string;
};

/** A change plus the local hash it was made from, which is saved once the server accepts it. */
export type SyncPlannedChange = SyncChange & { hash: string | null };
