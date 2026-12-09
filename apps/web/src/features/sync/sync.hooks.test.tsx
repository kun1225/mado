import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthUser } from '#/features/auth/auth.type';
import { setStorageAccount } from '#/features/storage/storage-account';

import { syncNow } from './sync.actions';
import {
  toSyncUserId,
  useIsFirstSyncRunning,
  useLibrarySync,
} from './sync.hooks';

const user = (plan: AuthUser['plan']): AuthUser => ({
  id: 'user-1',
  name: 'Kun',
  email: 'kun@example.com',
  plan,
});

const EMPTY_PAGE = { records: [], cursor: 0, more: false, reset: false };

let account = 0;
let fetchMock: ReturnType<typeof vi.fn>;

/** The server answers every pull with an empty page, after `gate` resolves. */
function serveSync(gate: Promise<void> = Promise.resolve()) {
  fetchMock = vi.fn(async () => {
    await gate;
    return new Response(JSON.stringify(EMPTY_PAGE), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
}

function pulls() {
  return fetchMock.mock.calls.filter(([url]) =>
    String(url).startsWith('/api/v1/sync/changes'),
  ).length;
}

function renderLibrarySync(plan: AuthUser['plan']) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    () => {
      useLibrarySync(user(plan));
      const edit = useMutation({ mutationFn: () => Promise.resolve() });
      return { isFirstSyncRunning: useIsFirstSyncRunning(), edit };
    },
    { wrapper },
  );
}

beforeEach(() => {
  vi.stubEnv('VITE_FLAG_SYNC', 'true');
  account += 1;
  setStorageAccount(`sync-hooks-${account}`);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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

describe('useLibrarySync (sync.spec.md)', () => {
  it('keeps a new device waiting until its first sync is done', async () => {
    let answer = () => {};
    serveSync(new Promise((resolve) => (answer = resolve)));

    const { result } = renderLibrarySync('paid');
    await waitFor(() => expect(pulls()).toBe(1));
    expect(result.current.isFirstSyncRunning).toBe(true);

    answer();
    await waitFor(() => expect(result.current.isFirstSyncRunning).toBe(false));
  });

  it('does not make a device that synced before wait for the network', async () => {
    serveSync();
    await syncNow();
    let answer = () => {};
    serveSync(new Promise((resolve) => (answer = resolve)));

    const { result } = renderLibrarySync('paid');

    await waitFor(() => expect(result.current.isFirstSyncRunning).toBe(false));
    expect(pulls()).toBe(1);
    answer();
    await act(() => syncNow());
  });

  it('syncs again after an edit, so other devices get it without a reload', async () => {
    serveSync();
    const { result } = renderLibrarySync('paid');
    await waitFor(() => expect(result.current.isFirstSyncRunning).toBe(false));
    await waitFor(() => expect(pulls()).toBe(1));

    await act(() => result.current.edit.mutateAsync());

    await waitFor(() => expect(pulls()).toBe(2));
  });

  it('syncs again when the window gets focus, so edits from another device arrive', async () => {
    serveSync();
    const { result } = renderLibrarySync('paid');
    await waitFor(() => expect(result.current.isFirstSyncRunning).toBe(false));
    await waitFor(() => expect(pulls()).toBe(1));

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => expect(pulls()).toBe(2));
  });

  it('sends nothing for a free account and never waits', async () => {
    serveSync();

    const { result } = renderLibrarySync('free');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(result.current.isFirstSyncRunning).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
