import { createFileRoute } from '@tanstack/react-router';

import {
  ReviewPanel,
  ReviewPanelSkeleton,
} from '#/features/review/components/review-panel';
import { useIsFirstSyncRunning } from '#/features/sync/sync.hooks';

export const Route = createFileRoute('/(app)/library/review')({
  component: ReviewPage,
});

// A new device's first sync is still bringing the sources, so "All reviewed"
// or "Nothing here yet" would be wrong for a moment.
function ReviewPage() {
  const isFirstSyncRunning = useIsFirstSyncRunning();
  return isFirstSyncRunning ? <ReviewPanelSkeleton /> : <ReviewPanel />;
}
