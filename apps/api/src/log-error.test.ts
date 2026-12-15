import { createHmac } from 'node:crypto';
import { format } from 'node:util';

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAuth } from './auth/auth.js';
import * as schema from './auth/auth.model.js';
import { createFeedbackStore } from './feedback/feedback.store.js';
import { createSyncStore } from './sync/sync.store.js';
import { createApp } from './app.js';

const SECRET = 'test-only-secret-with-at-least-32-characters';
const ORIGIN = 'http://localhost:3100';
const PRIVATE = 'private-value';

// An empty database: every query fails, as in an outage, and Drizzle's error
// then carries the query's values.
describe('logs when the database fails', () => {
  afterEach(() => vi.restoreAllMocks());

  it('never holds a feedback message or a session token', async () => {
    const logged = captureLogs();
    const database = drizzle(new PGlite(), { schema });
    const auth = createAuth({
      database,
      config: {
        databaseUrl: 'postgresql://unused',
        secret: SECRET,
        baseUrl: ORIGIN,
        webOrigin: ORIGIN,
        production: false,
        smtp: { host: 'localhost', port: 1025, secure: false, from: 'a@b.co' },
        google: null,
        emailPassword: true,
      },
    });
    const app = createApp({
      auth,
      feedbackStore: createFeedbackStore(database, SECRET),
      getClientIp: () => '192.0.2.1',
    });
    const send = (path: string, body: unknown) =>
      app.request(`${ORIGIN}/api/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify(body),
      });

    const feedback = await send('v1/feedback', {
      message: PRIVATE,
      email: `${PRIVATE}@example.com`,
    });
    const session = await app.request(`${ORIGIN}/api/auth/get-session`, {
      headers: { cookie: sessionCookie(PRIVATE) },
    });

    expect(feedback.status).toBe(500);
    expect(session.status).toBe(500);
    expect(logged()).toContain('does not exist');
    expect(logged()).not.toContain(PRIVATE);
  });

  it('never holds a synced record', async () => {
    const logged = captureLogs();
    const database = drizzle(new PGlite(), { schema });
    const app = createApp({
      auth: {
        handler: () => new Response(),
        api: {
          getSession: async () => ({ user: { id: PRIVATE, plan: 'paid' } }),
        },
      } as unknown as ReturnType<typeof createAuth>,
      syncStore: createSyncStore(database),
    });

    const response = await app.request('/api/v1/sync/changes', {
      headers: { 'x-mado-account': PRIVATE },
    });

    expect(response.status).toBe(500);
    expect(logged()).toContain('does not exist');
    expect(logged()).not.toContain(PRIVATE);
  });
});

// *** sessionCookie ***
// Signed like Better Auth does, so it gets as far as the session query.
function sessionCookie(token: string) {
  const signature = createHmac('sha256', SECRET).update(token).digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

// *** captureLogs ***
function captureLogs() {
  const lines: string[] = [];
  for (const level of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      lines.push(format(...args));
    });
  }
  return () => lines.join('\n');
}
