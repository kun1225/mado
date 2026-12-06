import { describe, expect, it } from 'vitest';

import { createR2Bucket, readR2Config, toObjectKey } from './sync-r2.js';

const ENV = {
  R2_ACCOUNT_ID: 'account',
  R2_BUCKET: 'mado-media-test',
  R2_ACCESS_KEY_ID: 'key-id',
  R2_SECRET_ACCESS_KEY: 'secret',
};

describe('readR2Config', () => {
  it('reads the bucket and uses the free-tier limits by default', () => {
    expect(readR2Config(ENV)).toEqual({
      accountId: 'account',
      bucket: 'mado-media-test',
      accessKeyId: 'key-id',
      secretAccessKey: 'secret',
      limits: { maxTotalBytes: 8 * 1024 ** 3, maxUserBytes: 2 * 1024 ** 3 },
    });
  });

  it('takes limits from the environment', () => {
    const config = readR2Config({
      ...ENV,
      R2_MAX_TOTAL_BYTES: '1000',
      R2_MAX_USER_BYTES: '100',
    });
    expect(config.limits).toEqual({ maxTotalBytes: 1000, maxUserBytes: 100 });
  });

  it('names every missing setting, but never a value', () => {
    expect(() => readR2Config({ R2_BUCKET: 'b' })).toThrow(
      /R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY/,
    );
  });
});

describe('createR2Bucket', () => {
  const bucket = createR2Bucket(readR2Config(ENV));

  it('signs an upload that only works for that exact size', async () => {
    const url = new URL(await bucket.signUpload(toObjectKey('u1', 'k1'), 42));
    expect(url.origin).toBe('https://account.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/mado-media-test/users/u1/k1');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-length',
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('X-Amz-Credential')).not.toContain('secret');
  });

  it('signs a download for an hour', async () => {
    const url = new URL(await bucket.signDownload(toObjectKey('u1', 'k1')));
    expect(url.pathname).toBe('/mado-media-test/users/u1/k1');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });
});
