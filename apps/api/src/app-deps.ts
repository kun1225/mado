import { createAuth } from './auth/auth.js';
import type { AuthConfig } from './auth/auth.type.js';
import type { createDatabase } from './database/database.js';
import { createFeedbackStore } from './feedback/feedback.store.js';
import { readFlags } from './flags/flags.js';
import { createSyncStore } from './sync/sync.store.js';
import type { SyncFiles } from './sync/sync.type.js';

type Database = ReturnType<typeof createDatabase>['db'];

// One place builds the parts, so the Node server and the Worker cannot drift apart.
// Only the file sync factory differs: locally a missing R2 setting should fail loudly.
export function createAppDeps(
  db: Database,
  config: AuthConfig,
  createSyncFiles: (db: Database) => SyncFiles | undefined,
) {
  const syncOn = readFlags().sync;
  return {
    auth: createAuth({ database: db, config }),
    feedbackStore: createFeedbackStore(db, config.secret),
    syncStore: syncOn ? createSyncStore(db) : undefined,
    syncFiles: syncOn ? createSyncFiles(db) : undefined,
    webOrigin: config.webOrigin,
  };
}
