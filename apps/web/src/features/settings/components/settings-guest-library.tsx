import { Button } from '@repo/ui/button';

import {
  useGuestLibrarySummary,
  useMoveGuestLibrary,
} from '#/features/import/guest-library.hooks';
import type { GuestLibrarySummary } from '#/features/import/guest-library.type';

import { SettingsProgress } from './settings-progress';

const GUEST_LIBRARY_TITLE_ID = 'settings-guest-library-title';

/** A signed-in library starts empty, so without this the guest's saves look lost. */
export function SettingsGuestLibrary() {
  const summary = useGuestLibrarySummary();
  const { startMove, moving, progress } = useMoveGuestLibrary();
  if (!summary) return null;

  return (
    <section aria-labelledby={GUEST_LIBRARY_TITLE_ID} className="space-y-4">
      <div className="space-y-1">
        <h3 id={GUEST_LIBRARY_TITLE_ID} className="t-l-2">
          Guest library
        </h3>
        <p className="t-b-3 text-muted-fg tabular-nums">
          {toSummaryText(summary)} saved on this device before you signed in.
          Copy them to your account, trash included. The guest library stays as
          it is.
        </p>
      </div>
      <Button variant="outline" disabled={moving} onClick={startMove}>
        {moving ? 'Copying…' : 'Copy to my account'}
      </Button>
      {progress && (
        <SettingsProgress
          name="Copy progress"
          label={`Copying source ${progress.done} of ${progress.total}…`}
          progress={progress}
        />
      )}
    </section>
  );
}

// *** toSummaryText ***
function toSummaryText({ sourceCount, collectionCount }: GuestLibrarySummary) {
  const sources = `${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'}`;
  const collections = `${collectionCount} ${collectionCount === 1 ? 'collection' : 'collections'}`;
  if (collectionCount === 0) return sources;
  if (sourceCount === 0) return collections;
  return `${sources} and ${collections}`;
}
