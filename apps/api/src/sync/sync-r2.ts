import { AwsClient } from 'aws4fetch';
import { z } from 'zod';

import type { SyncBucket, SyncR2Config } from './sync.type.js';

const UPLOAD_SECONDS = 15 * 60;
const DOWNLOAD_SECONDS = 60 * 60;
const GIGABYTE = 1024 ** 3;

// Under R2's 10 GB free tier, with room to spare. R2 itself has no spending cap.
const DEFAULT_MAX_TOTAL_BYTES = 8 * GIGABYTE;
const DEFAULT_MAX_USER_BYTES = 2 * GIGABYTE;

const r2EnvSchema = z.object({
  R2_ACCOUNT_ID: z.string().min(1),
  R2_BUCKET: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_MAX_TOTAL_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_MAX_TOTAL_BYTES),
  R2_MAX_USER_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_MAX_USER_BYTES),
});

/**
 * Signs URLs so files go between the browser and R2 directly. A Worker limits
 * the size of a request body, and Mado allows 512 MB files.
 */
export function createR2Bucket(config: SyncR2Config): SyncBucket {
  // The S3 API, not an R2 binding, because local dev runs the API on Node.
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  const toUrl = (objectKey: string, seconds?: number) => {
    const url = new URL(
      `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${objectKey}`,
    );
    if (seconds) url.searchParams.set('X-Amz-Expires', String(seconds));
    return url;
  };

  return {
    // Signing content-length makes R2 refuse any other size, so the limits hold.
    signUpload: async (objectKey, sizeBytes) =>
      (
        await client.sign(toUrl(objectKey, UPLOAD_SECONDS), {
          method: 'PUT',
          headers: { 'content-length': String(sizeBytes) },
          aws: { signQuery: true, allHeaders: true },
        })
      ).url,

    signDownload: async (objectKey) =>
      (
        await client.sign(toUrl(objectKey, DOWNLOAD_SECONDS), {
          method: 'GET',
          aws: { signQuery: true },
        })
      ).url,

    deleteObject: async (objectKey) => {
      const response = await client.fetch(toUrl(objectKey), {
        method: 'DELETE',
      });
      if (!response.ok && response.status !== 404) {
        throw new Error(
          `Deleting ${objectKey} from R2 failed with ${response.status}`,
        );
      }
    },
  };
}

export function readR2Config(
  env: Record<string, string | undefined> = process.env,
): SyncR2Config {
  const values = r2EnvSchema.safeParse(env);
  if (!values.success) {
    const fields = values.error.issues
      .map((issue) => issue.path.join('.'))
      .join(', ');
    throw new Error(`Sync needs these R2 settings: ${fields}`);
  }
  return {
    accountId: values.data.R2_ACCOUNT_ID,
    bucket: values.data.R2_BUCKET,
    accessKeyId: values.data.R2_ACCESS_KEY_ID,
    secretAccessKey: values.data.R2_SECRET_ACCESS_KEY,
    limits: {
      maxTotalBytes: values.data.R2_MAX_TOTAL_BYTES,
      maxUserBytes: values.data.R2_MAX_USER_BYTES,
    },
  };
}

/** Every user has a folder, so one user's URL can't reach another's files. */
export function toObjectKey(userId: string, storageKey: string): string {
  return `users/${userId}/${storageKey}`;
}
