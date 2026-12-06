import { readAuthConfig } from './auth/auth.js';
import { createDatabase } from './database/database.js';
import { cleanUpUnusedFiles, createSyncFilesOrLog } from './sync/sync-files.js';
import { createApp } from './app.js';
import { createAppDeps } from './app-deps.js';
import type { WorkerContext, WorkerEnv } from './worker.type.js';

export default {
  // A Worker cannot reuse a database connection across requests, so each
  // request opens its own. Hyperdrive does the real pooling.
  async fetch(request: Request, env: WorkerEnv, context: WorkerContext) {
    const config = readAuthConfig({
      ...process.env,
      DATABASE_URL: env.HYPERDRIVE.connectionString,
    });
    const { db, pool } = createDatabase(config.databaseUrl);
    const app = createApp({
      ...createAppDeps(db, config, createSyncFilesOrLog),
      getClientIp: (c) => c.req.header('cf-connecting-ip'),
    });

    try {
      return await app.fetch(request);
    } finally {
      context.waitUntil(pool.end());
    }
  },

  // The hourly cron in wrangler.jsonc. It runs even with sync off, because files
  // marked unused before sync was turned off still need deleting.
  async scheduled(_event: unknown, env: WorkerEnv, context: WorkerContext) {
    const { db, pool } = createDatabase(env.HYPERDRIVE.connectionString);
    const files = createSyncFilesOrLog(db);
    context.waitUntil(
      (files ? cleanUpUnusedFiles(files) : Promise.resolve()).finally(() =>
        pool.end(),
      ),
    );
  },
};
