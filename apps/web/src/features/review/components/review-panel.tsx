import { Button } from '@repo/ui/button';
import { Kbd } from '@repo/ui/kbd';

import { useReview } from '#/features/review/review.hooks';
import { useShortcuts } from '#/features/shortcuts/shortcuts.hooks';
import { SourcesEmptyState } from '#/features/sources/components/sources-empty-state';

import { ReviewSource } from './review-source';

export function ReviewPanel() {
  const review = useReview();
  useShortcuts(
    { 'keep-selected': review.keep, 'delete-selected': review.remove },
    review.current !== undefined,
  );

  if (review.isError) {
    return (
      <p className="m-auto py-6 t-b-3 text-danger">
        Unable to load your library.
      </p>
    );
  }

  if (!review.isPending && review.totalCount === 0) {
    return (
      <div className="m-auto py-6">
        <SourcesEmptyState />
      </div>
    );
  }

  if (!review.isPending && review.leftCount === 0) {
    return (
      <ReviewDone
        onRestart={review.restart}
        isRestarting={review.isRestarting}
      />
    );
  }

  if (!review.current) return <ReviewPanelSkeleton />;

  return (
    <section
      aria-label="Review"
      className="flex flex-1 flex-col items-center gap-4 pt-4"
    >
      {/* Above the source, because the Undo toast covers the bottom after every delete. */}
      <div className="flex items-center gap-4">
        <Button
          variant="outline"
          disabled={review.isBusy}
          onClick={review.remove}
        >
          Delete <Kbd>⌫</Kbd>
        </Button>
        <p aria-live="polite" className="t-b-4 text-muted-fg tabular-nums">
          {review.leftCount} left
        </p>
        <Button disabled={review.isBusy} onClick={review.keep}>
          Keep <Kbd>K</Kbd>
        </Button>
      </div>

      <ReviewSource key={review.current.id} source={review.current} />
    </section>
  );
}

// *** ReviewDone ***
function ReviewDone({
  onRestart,
  isRestarting,
}: {
  onRestart: () => void;
  isRestarting: boolean;
}) {
  return (
    <div className="m-auto py-6 text-center">
      <p className="t-h-9">All reviewed</p>
      <p className="mt-1 mb-4 t-b-3 text-muted-fg">
        New saves will show up here.
      </p>
      <Button variant="outline" disabled={isRestarting} onClick={onRestart}>
        Review everything again
      </Button>
    </div>
  );
}

// *** ReviewPanelSkeleton ***
export function ReviewPanelSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your library"
      className="m-auto size-24 animate-pulse rounded-md bg-muted motion-reduce:animate-none"
    />
  );
}
