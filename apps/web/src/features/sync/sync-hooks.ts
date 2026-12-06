import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import type { AuthUser } from '#/features/auth/auth.type';
import { collectionKeys } from '#/features/collections/collection-hooks';
import { sourceKeys } from '#/features/sources/hooks/source-hooks';

import { runSync } from './sync-actions';

/** Syncs once when the page loads. Step 4 in sync.spec.md adds the other times. */
export function useSyncOnLoad(user: AuthUser | null | undefined) {
  const queryClient = useQueryClient();
  const userId = toSyncUserId(user);

  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: sourceKeys.all });
      void queryClient.invalidateQueries({ queryKey: collectionKeys.all });
    };
    runSync()
      .then((changedLocally) => {
        if (changedLocally) refresh();
      })
      .catch((error: unknown) => {
        // Pages and batches before the failure are already saved locally.
        refresh();
        console.error('Sync failed:', error);
      });
  }, [queryClient, userId]);
}

// *** toSyncUserId ***
// Sync keeps the library in the cloud, which only the paid plan includes.
function toSyncUserId(user: AuthUser | null | undefined): string | undefined {
  return user?.plan === 'paid' ? user.id : undefined;
}

export { toSyncUserId };
