import { type Context, Hono } from 'hono';
import { z } from 'zod';

import { readJsonBody } from '../json-body.js';

import type {
  SyncFiles,
  SyncKind,
  SyncReadUser,
  SyncStore,
} from './sync.type.js';
import { toObjectKey } from './sync-r2.js';

const ACCOUNT_HEADER = 'x-mado-account';
const PAGE_SIZE = 500;
const MAX_CHANGES = 500;
const MAX_FILES = 100;
// Matches MAX_FILE_MB in the web app.
const MAX_FILE_BYTES = 512 * 1024 * 1024;

// *** arrayOf ***
// `z.array` checks every item and keeps an issue for each bad one, even past
// `.max()`, so a 4 MB body of bad items took 30 seconds and 2 GB. This stops at
// the first problem.
function arrayOf<T extends z.ZodType>(item: T, max = Infinity) {
  return z.custom<z.output<T>[]>(
    (value) =>
      Array.isArray(value) &&
      value.length <= max &&
      value.every((entry) => item.safeParse(entry).success),
  );
}

// Only the fields every client relies on. Loose objects keep the rest, so a
// field added by a newer client survives a trip through the server.
const RECORD_SCHEMAS = {
  source: z.looseObject({
    id: z.uuid(),
    name: z.string(),
    kind: z.string(),
    collectionIds: arrayOf(z.uuid()),
    tags: arrayOf(z.string()),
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
  changes: arrayOf(changeSchema, MAX_CHANGES),
});

const sinceSchema = z.coerce.number().int().min(0).default(0);
// Both or neither: the newest record the device knows and its version then.
const anchorSchema = z
  .object({
    anchor: z.uuid().optional(),
    anchorVersion: z.coerce.number().int().min(1).optional(),
  })
  .refine(({ anchor, anchorVersion }) => !anchor === !anchorVersion)
  .transform(({ anchor, anchorVersion }) =>
    anchor && anchorVersion
      ? { id: anchor, version: anchorVersion }
      : undefined,
  );

// No slash or dot, so a key can never leave the user's folder in the bucket.
const storageKeySchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);

const uploadUrlsSchema = z.object({
  files: arrayOf(
    z.object({
      key: storageKeySchema,
      sizeBytes: z.number().int().min(1).max(MAX_FILE_BYTES),
    }),
    MAX_FILES,
  ).refine(
    (files) => new Set(files.map((file) => file.key)).size === files.length,
  ),
});

const downloadUrlsSchema = z.object({
  keys: arrayOf(storageKeySchema, MAX_FILES),
});

export function createSyncRouter({
  syncStore,
  files,
  readUser,
}: {
  syncStore: SyncStore;
  /** Without it, records sync and files do not. */
  files?: SyncFiles;
  readUser: SyncReadUser;
}) {
  const router = new Hono<{ Variables: { userId: string } }>();

  router.use(async (c, next) => {
    const user = await readUser(c);
    if (!user) return c.json({ error: 'unauthorized' }, 401);
    // Sync keeps records and files in the cloud, which only the paid plan includes.
    if (user.plan !== 'paid') {
      return c.json({ error: 'paid-plan-required' }, 403);
    }
    // The client names the account whose library it holds. Another tab can
    // swap the session cookie mid-sync, and then the two must not mix.
    if (c.req.header(ACCOUNT_HEADER) !== user.id) {
      return c.json({ error: 'account-mismatch' }, 409);
    }
    c.set('userId', user.id);
    await next();
  });

  router.get('/changes', async (c) => {
    const since = sinceSchema.safeParse(c.req.query('since'));
    const anchor = anchorSchema.safeParse({
      anchor: c.req.query('anchor'),
      anchorVersion: c.req.query('anchorVersion'),
    });
    if (!since.success || !anchor.success) return invalidSync(c);
    return c.json(
      await syncStore.listChanges(
        c.get('userId'),
        since.data,
        PAGE_SIZE,
        anchor.data,
      ),
    );
  });

  router.post('/push', async (c) => {
    const body = pushBodySchema.safeParse(await readJsonBody(c));
    if (!body.success) return invalidSync(c);
    return c.json({
      results: await syncStore.push(c.get('userId'), body.data.changes),
    });
  });

  if (files) addFileRoutes(router, files);

  return router;
}

// *** addFileRoutes ***
// R2 has no spending cap, so the limits are checked here, before any URL is signed.
function addFileRoutes(
  router: Hono<{ Variables: { userId: string } }>,
  { fileStore, bucket, limits }: SyncFiles,
) {
  router.post('/files/upload-urls', async (c) => {
    const body = uploadUrlsSchema.safeParse(await readJsonBody(c));
    if (!body.success) return invalidSync(c);
    const userId = c.get('userId');
    const reserved = await fileStore.reserve(userId, body.data.files, limits);
    if (reserved !== 'ok') {
      return c.json(
        { error: 'storage-full', message: 'Cloud storage is full' },
        507,
      );
    }
    const urls = await Promise.all(
      body.data.files.map(async (file) => ({
        key: file.key,
        url: await bucket.signUpload(
          toObjectKey(userId, file.key),
          file.sizeBytes,
        ),
      })),
    );
    return c.json({ urls });
  });

  router.post('/files/download-urls', async (c) => {
    const body = downloadUrlsSchema.safeParse(await readJsonBody(c));
    if (!body.success) return invalidSync(c);
    const userId = c.get('userId');
    // Only files an upload was signed for, so a file no device ever uploaded
    // costs no R2 request on every run.
    const stored = await fileStore.listStored(userId, body.data.keys);
    const urls = await Promise.all(
      stored.map(async (key) => ({
        key,
        url: await bucket.signDownload(toObjectKey(userId, key)),
      })),
    );
    return c.json({ urls });
  });
}

// *** invalidSync ***
function invalidSync(c: Context) {
  return c.json(
    { error: 'invalid-sync', message: 'The sync request is not valid' },
    400,
  );
}
