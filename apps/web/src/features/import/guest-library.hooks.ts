import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { toast } from '@repo/ui/sonner';

import { invalidateAfterSourceChange } from '#/features/sources/source.hooks';
import { requestPersistentStorage } from '#/features/storage/persistent-storage';
import { createProgressStore } from '#/hooks/use-progress-store';

import {
  moveGuestLibrary,
  readGuestLibrarySummary,
} from './guest-library.actions';
import type { GuestLibraryMoveResult } from './guest-library.type';
import { isQuotaError } from './import.actions';
import type { ImportProgress } from './import.type';

const { useProgress, setProgress } = createProgressStore<ImportProgress>();

const GUEST_SUMMARY_KEY = ['guest-library'] as const;
const MOVE_MUTATION_KEY = ['move-guest-library'] as const;

const MOVE_ERROR_MESSAGES = {
  space:
    'Not enough space on this device to copy everything. Free some space and try again.',
  unknown: 'Could not copy the guest library. Please try again.',
};

/** Null or undefined when there is nothing to show. */
export function useGuestLibrarySummary() {
  return useQuery({
    queryKey: GUEST_SUMMARY_KEY,
    queryFn: readGuestLibrarySummary,
    // It only reads this device, so being offline must not pause it.
    networkMode: 'always',
  }).data;
}

/** Callbacks live on the mutation, so the toast still shows after the settings close. */
export function useMoveGuestLibrary() {
  const queryClient = useQueryClient();
  const progress = useProgress();
  // Reopening the settings mid-move still shows it as busy.
  const moving = useIsMutating({ mutationKey: MOVE_MUTATION_KEY }) > 0;

  const { mutate } = useMutation({
    mutationKey: MOVE_MUTATION_KEY,
    networkMode: 'always',
    mutationFn: () => moveGuestLibrary(setProgress),
    onSuccess: (result) => {
      if (result.sourceCount > 0) void requestPersistentStorage();
      const show = result.failedCount > 0 ? toast.error : toast.success;
      show(toMoveMessage(result));
    },
    onError: (error) => {
      console.error('Failed to copy the guest library', error);
      toast.error(
        isQuotaError(error)
          ? MOVE_ERROR_MESSAGES.space
          : MOVE_ERROR_MESSAGES.unknown,
      );
    },
    // Some sources may be saved even when it fails part way.
    onSettled: () => {
      setProgress(null);
      return invalidateAfterSourceChange(queryClient);
    },
  });

  return { startMove: () => mutate(), moving, progress };
}

// *** toMoveMessage ***
function toMoveMessage(result: GuestLibraryMoveResult): string {
  const { existingCount, missingFileCount, failedCount } = result;
  const copied = toCopiedText(result);
  if (!copied && failedCount === 0) {
    return 'Everything was already in your account.';
  }

  return [
    copied,
    existingCount > 0 &&
      `${toCount(existingCount, 'source')} ${existingCount === 1 ? 'was' : 'were'} already there.`,
    missingFileCount > 0 &&
      `${toCount(missingFileCount, 'file')} ${missingFileCount === 1 ? 'was' : 'were'} missing.`,
    failedCount > 0 &&
      `${toCount(failedCount, 'source')} could not be copied. Please try again.`,
  ]
    .filter(Boolean)
    .join(' ');
}

// *** toCopiedText ***
function toCopiedText({
  sourceCount,
  collectionCount,
}: GuestLibraryMoveResult): string | null {
  const parts = [
    sourceCount > 0 && toCount(sourceCount, 'source'),
    collectionCount > 0 && toCount(collectionCount, 'collection'),
  ].filter(Boolean);
  return parts.length > 0
    ? `Copied ${parts.join(' and ')} to your account.`
    : null;
}

// *** toCount ***
function toCount(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
