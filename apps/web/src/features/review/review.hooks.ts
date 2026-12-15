import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { toast } from '@repo/ui/sonner';

import {
  invalidateAfterSourceChange,
  useAllSources,
  useDeleteSource,
} from '#/features/sources/source.hooks';

import { listUnreviewedSources, pickRandomSource } from './review';
import { keepSource, restartReview } from './review.actions';

/** One random source at a time, until every source is kept or deleted. */
export function useReview() {
  const sourcesQuery = useAllSources();
  const keepMutation = useKeepSource();
  const deleteMutation = useDeleteSource();
  const restartMutation = useRestartReview();
  const [currentId, setCurrentId] = useState<string | null>(null);

  const unreviewed = listUnreviewedSources(sourcesQuery.data ?? []);
  const current = unreviewed.find((source) => source.id === currentId);
  // Picks only when the current one is done, so a background refetch never
  // swaps the source under a user who is about to press Delete.
  if (!current && unreviewed.length > 0) {
    setCurrentId(pickRandomSource(unreviewed)?.id ?? null);
  }

  const isBusy = keepMutation.isPending || deleteMutation.isPending;

  function keep() {
    if (current && !isBusy) keepMutation.mutate(current.id);
  }

  function remove() {
    if (!current || isBusy) return;
    deleteMutation.mutate(current.id, {
      onError: () => toast.error('Could not delete it. Try again.'),
    });
  }

  return {
    isPending: sourcesQuery.isPending,
    isError: sourcesQuery.isError,
    totalCount: sourcesQuery.data?.length ?? 0,
    leftCount: unreviewed.length,
    current,
    isBusy,
    keep,
    remove,
    restart: () => restartMutation.mutate(),
    isRestarting: restartMutation.isPending,
  };
}

// *** useKeepSource ***
function useKeepSource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: keepSource,
    onSuccess: () => invalidateAfterSourceChange(queryClient),
    onError: () => toast.error('Could not keep it. Try again.'),
  });
}

// *** useRestartReview ***
function useRestartReview() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: restartReview,
    onSuccess: () => invalidateAfterSourceChange(queryClient),
    onError: () => toast.error('Could not start again. Try again.'),
  });
}
