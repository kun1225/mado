import { useEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';

import type { AuthUser } from '#/features/auth/auth.type';
import { invalidateAfterSourceChange } from '#/features/sources/source.hooks';

import { isFirstSync, syncAfterEdit, syncNow } from './sync.actions';

const syncKeys = {
  all: ['sync'] as const,
  firstRun: (userId: string | undefined) =>
    [...syncKeys.all, 'first-run', userId] as const,
};

/**
 * Syncs when the page loads, after every edit, when the window gets focus and
 * when the network comes back. Without the edit and focus runs, a change made
 * on one device reached another only after both pages were loaded again.
 */
export function useLibrarySync(user: AuthUser | null | undefined) {
  const queryClient = useQueryClient();
  const userId = toSyncUserId(user);

  // A query, so pages can wait while a device that never synced gets its library.
  useQuery({
    queryKey: syncKeys.firstRun(userId),
    queryFn: () => syncOnLoad(queryClient),
    enabled: userId !== undefined,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!userId) return;
    return subscribeToSyncTriggers(queryClient);
  }, [queryClient, userId]);
}

/**
 * True while the first sync of this page load runs on a device that never
 * synced. Its empty library is not the real one yet, so pages show a skeleton
 * instead of "Nothing here yet".
 */
export function useIsFirstSyncRunning(): boolean {
  return useIsFetching({ queryKey: [...syncKeys.all, 'first-run'] }) > 0;
}

// *** toSyncUserId ***
// Sync keeps the library in the cloud, which only the paid plan includes.
function toSyncUserId(user: AuthUser | null | undefined): string | undefined {
  return user?.plan === 'paid' ? user.id : undefined;
}

// *** syncOnLoad ***
// Waits for the run only on a device that never synced. Anywhere else the
// library is already here, so it shows at once and the run goes on behind it.
async function syncOnLoad(queryClient: QueryClient): Promise<boolean> {
  const first = await isFirstSync();
  const run = syncAndRefresh(queryClient, syncNow);
  if (first) await run;
  return first;
}

// *** subscribeToSyncTriggers ***
function subscribeToSyncTriggers(queryClient: QueryClient): () => void {
  const pull = () => void syncAndRefresh(queryClient, syncNow);
  const push = () => void syncAndRefresh(queryClient, syncAfterEdit);
  const pullWhenVisible = () => {
    if (document.visibilityState === 'visible') pull();
  };

  // Every library write goes through a mutation. An import that fails part
  // way may still have saved sources, so a failed one counts too.
  const stopMutations = queryClient.getMutationCache().subscribe((event) => {
    if (event.type !== 'updated') return;
    if (event.action.type === 'success' || event.action.type === 'error') {
      push();
    }
  });
  // Switching between two windows side by side changes focus, not visibility.
  window.addEventListener('focus', pull);
  document.addEventListener('visibilitychange', pullWhenVisible);
  window.addEventListener('online', pull);

  return () => {
    stopMutations();
    window.removeEventListener('focus', pull);
    document.removeEventListener('visibilitychange', pullWhenVisible);
    window.removeEventListener('online', pull);
  };
}

// *** syncAndRefresh ***
async function syncAndRefresh(
  queryClient: QueryClient,
  sync: () => Promise<boolean>,
): Promise<void> {
  try {
    if (await sync()) await invalidateAfterSourceChange(queryClient);
  } catch (error) {
    // Pages and batches before the failure are already saved locally.
    await invalidateAfterSourceChange(queryClient);
    console.error('Sync failed:', error);
  }
}

export { toSyncUserId };
