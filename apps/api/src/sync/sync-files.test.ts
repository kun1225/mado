import { describe, expect, it } from 'vitest';

import type { SyncFiles, SyncUnusedFile } from './sync.type.js';
import { cleanUpUnusedFiles } from './sync-files.js';

const NOW = new Date('2026-12-31T00:00:00Z');
const UNUSED: SyncUnusedFile[] = [
  { userId: 'alice', storageKey: 'a' },
  { userId: 'bob', storageKey: 'b' },
];

const fakeFiles = (deleteObject: (key: string) => Promise<void>) => {
  const calls = {
    before: [] as Date[],
    deleted: [] as string[],
    forgotten: [] as SyncUnusedFile[],
  };
  const files: SyncFiles = {
    limits: { maxTotalBytes: 1, maxUserBytes: 1 },
    fileStore: {
      reserve: async () => 'ok',
      listUnused: async (before) => {
        calls.before = [...calls.before, before];
        return UNUSED;
      },
      listStored: async () => [],
      forget: async (forgotten) => {
        calls.forgotten = [...calls.forgotten, ...forgotten];
      },
    },
    bucket: {
      signUpload: async () => '',
      signDownload: async () => '',
      deleteObject: async (key) => {
        calls.deleted = [...calls.deleted, key];
        await deleteObject(key);
      },
    },
  };
  return { files, calls };
};

describe('cleanUpUnusedFiles', () => {
  it('deletes files unused for 30 days from R2, then forgets them', async () => {
    const { files, calls } = fakeFiles(async () => undefined);
    await cleanUpUnusedFiles(files, NOW);

    expect(calls.before).toEqual([new Date('2026-12-01T00:00:00Z')]);
    expect(calls.deleted).toEqual(['users/alice/a', 'users/bob/b']);
    expect(calls.forgotten).toEqual(UNUSED);
  });

  it('keeps counting a file R2 failed to delete, so the next run tries again', async () => {
    const { files, calls } = fakeFiles(async (key) => {
      if (key === 'users/alice/a') throw new Error('R2 is down');
    });
    await cleanUpUnusedFiles(files, NOW);

    expect(calls.forgotten).toEqual([{ userId: 'bob', storageKey: 'b' }]);
  });
});
