import { createFileRoute } from '@tanstack/react-router';

import { TagCanvas } from '#/features/canvas/components/tag-canvas';
import { useIsFirstSyncRunning } from '#/features/sync/sync.hooks';

export const Route = createFileRoute('/(app)/library/canvas')({
  component: CanvasPage,
});

// A new device's first sync is still bringing the sources, so the canvas would
// lay out an empty board and then jump.
function CanvasPage() {
  const isFirstSyncRunning = useIsFirstSyncRunning();
  return isFirstSyncRunning ? <div className="flex-1" /> : <TagCanvas />;
}
