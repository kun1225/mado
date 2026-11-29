import { type Context, Hono } from 'hono';
import { z } from 'zod';

import { readJsonBody } from '../json-body.js';
import type { SyncKind, SyncReadUserId, SyncStore } from './sync.type.js';

const ACCOUNT_HEADER = 'x-mado-account';
const PAGE_SIZE = 500;
const MAX_CHANGES = 500;

// Only the fields every client relies on. Loose objects keep the rest, so a
// field added by a newer client survives a trip through the server.
const RECORD_SCHEMAS = {
  source: z.looseObject({
    id: z.uuid(),
    name: z.string(),
    kind: z.string(),
    collectionIds: z.array(z.uuid()),
    tags: z.array(z.string()),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: z.string().nullable(),
  }),
  collection: z.looseObject({
    id: z.uuid(),
    name: z.string(),
    parentId: z.uuid().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: z.string().nullable(),
  }),
} satisfies Record<SyncKind, z.ZodType>;

const changeSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(['source', 'collection']),
    baseVersion: z.number().int().positive().nullable(),
    data: z.record(z.string(), z.unknown()).nullable(),
  })
  .refine(
    (change) =>
      change.data === null ||
      (change.data.id === change.id &&
        RECORD_SCHEMAS[change.kind].safeParse(change.data).success),
  );

const pushBodySchema = z.object({
  changes: z.array(changeSchema).max(MAX_CHANGES),
});

const sinceSchema = z.coerce.number().int().min(0).default(0);

export function createSyncRouter({
  syncStore,
  readUserId,
}: {
  syncStore: SyncStore;
  readUserId: SyncReadUserId;
}) {
  const router = new Hono<{ Variables: { userId: string } }>();

  router.use(async (c, next) => {
    const userId = await readUserId(c);
    if (!userId) return c.json({ error: 'unauthorized' }, 401);
    // The client names the account whose library it holds. Another tab can
    // swap the session cookie mid-sync, and then the two must not mix.
    if (c.req.header(ACCOUNT_HEADER) !== userId) {
      return c.json({ error: 'account-mismatch' }, 409);
    }
    c.set('userId', userId);
    await next();
  });

  router.get('/changes', async (c) => {
    const since = sinceSchema.safeParse(c.req.query('since'));
    if (!since.success) return invalidSync(c);
    return c.json(
      await syncStore.listChanges(c.get('userId'), since.data, PAGE_SIZE),
    );
  });

  router.post('/push', async (c) => {
    const body = pushBodySchema.safeParse(await readJsonBody(c));
    if (!body.success) return invalidSync(c);
    return c.json({
      results: await syncStore.push(c.get('userId'), body.data.changes),
    });
  });

  return router;
}

// *** invalidSync ***
function invalidSync(c: Context) {
  return c.json(
    { error: 'invalid-sync', message: 'The sync request is not valid' },
    400,
  );
}
