import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';

import { readAuthConfig } from './auth/auth.js';
import { createDatabase } from './database/database.js';
import { createSyncFiles } from './sync/sync-files.js';
import { createApp } from './app.js';
import { createAppDeps } from './app-deps.js';

const config = readAuthConfig();
// pg closes a connection after 10 idle seconds, and opening one to a database
// in another region takes over a second. A long-lived server keeps them, so a
// sync after a short pause doesn't pay that again.
const { db, pool } = createDatabase(config.databaseUrl, {
  idleTimeoutMillis: 0,
});
// Neon drops kept connections when its compute sleeps. The pool removes the
// dead one and opens a new one on the next query; unhandled, the error would
// stop the server.
pool.on('error', (error) => {
  console.warn('Dropped an idle database connection:', error.message);
});
await pool.query('SELECT 1');
const port = Number(process.env.PORT ?? 4000);
const app = createApp({
  ...createAppDeps(db, config, createSyncFiles),
  // No proxy trust: in production the Cloudflare Worker reads the client IP instead.
  getClientIp: (c) => getConnInfo(c).remote.address,
});
const server = serve({ fetch: app.fetch, port }, () => {
  console.log(`API listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => {
      void pool.end();
    });
  });
}
