import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';

import { createAuthRouter } from './auth/auth.route.js';
import type { AuthInstance } from './auth/auth.type.js';
import { createFeedbackRouter } from './feedback/feedback.route.js';
import type { FeedbackStore } from './feedback/feedback.type.js';
import { createSitesRouter } from './sites/site-preview.route.js';
import { createSyncRouter } from './sync/sync.route.js';
import type { SyncFiles, SyncStore } from './sync/sync.type.js';
import type { AppGetClientIp } from './app.type.js';
import { toLoggable } from './log-error.js';

// Matches the limit Express's JSON parser had, so big bodies stay rejected.
const MAX_BODY_BYTES = 100 * 1024;
// A push carries whole records, and one text source alone can hold 1 MB of text.
const SYNC_MAX_BODY_BYTES = 4 * 1024 * 1024;

// CORS and auth must trust the same origin, so both use the checked config.
// The runtime decides the client IP: the Node socket locally, a header on Workers.
export function createApp({
  auth,
  feedbackStore,
  syncStore,
  syncFiles,
  webOrigin = 'http://localhost:3100',
  getClientIp = () => undefined,
}: {
  auth?: AuthInstance;
  feedbackStore?: FeedbackStore;
  syncStore?: SyncStore;
  syncFiles?: SyncFiles;
  webOrigin?: string;
  getClientIp?: AppGetClientIp;
} = {}) {
  const app = new Hono().basePath('/api');

  // Hono's own handler logs the whole error, and a database error holds user data.
  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    console.error('Request failed:', toLoggable(error));
    return c.json({ error: 'internal', message: 'Something went wrong' }, 500);
  });

  app.use(cors({ origin: webOrigin, credentials: true }));

  const smallBody = bodyLimit({ maxSize: MAX_BODY_BYTES });
  // Before the auth routes, because Better Auth reads a body of any size.
  app.use('/auth/*', smallBody);
  if (auth) app.route('/', createAuthRouter(auth, getClientIp));

  app.get('/health', (c) => c.json({ status: 'ok' }));

  const syncBody = bodyLimit({ maxSize: SYNC_MAX_BODY_BYTES });
  app.use('/v1/*', (c, next) =>
    (c.req.path.startsWith('/api/v1/sync/') ? syncBody : smallBody)(c, next),
  );
  app.route('/v1/sites', createSitesRouter({ appOrigin: webOrigin }));

  if (feedbackStore)
    app.route(
      '/v1/feedback',
      createFeedbackRouter({ feedbackStore, getClientIp }),
    );

  if (auth && syncStore)
    app.route(
      '/v1/sync',
      createSyncRouter({
        syncStore,
        files: syncFiles,
        readUser: async (c) => {
          const session = await auth.api.getSession({
            headers: c.req.raw.headers,
          });
          if (!session) return undefined;
          const { id, plan } = session.user;
          return { id, plan: plan === 'paid' ? 'paid' : 'free' };
        },
      }),
    );

  return app;
}
