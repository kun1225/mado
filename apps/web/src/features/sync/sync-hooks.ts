import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { collectionKeys } from '#/features/collections/collection-hooks';
import { sourceKeys } from '#/features/sources/hooks/source-hooks';

import { runSync } from './sync-actions';

/** Syncs once when the page loads. Step 4 in sync.spec.md adds the other times. */
export function useSyncOnLoad(userId: string | undefined) {
  const queryClient = useQueryClient();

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
