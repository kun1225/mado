import { describe, expect, it } from 'vitest';

import type { AuthUser } from '#/features/auth/auth.type';

import { toSyncUserId } from './sync.hooks';

const user = (plan: AuthUser['plan']): AuthUser => ({
  id: 'user-1',
  name: 'Kun',
  email: 'kun@example.com',
  plan,
});

describe('toSyncUserId', () => {
  it('syncs a paid account', () => {
    expect(toSyncUserId(user('paid'))).toBe('user-1');
  });

  it('keeps a free account local only', () => {
    expect(toSyncUserId(user('free'))).toBeUndefined();
  });

  it('keeps a guest local only', () => {
    expect(toSyncUserId(null)).toBeUndefined();
  });
});
