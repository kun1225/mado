import { createFileRoute, Outlet, useParams } from '@tanstack/react-router';

import { ActionDock } from '#/components/action-dock/action-dock';
import { useIsSourceStorageSupported } from '#/features/sources/source.hooks';
import { StorageUnsupportedNotice } from '#/features/storage/components/storage-unsupported-notice';

export const Route = createFileRoute('/(app)/collection')({
  // Each library lives on its own device, so Google would only ever see an empty one.
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const isStorageSupported = useIsSourceStorageSupported();
  const { collectionId } = useParams({ strict: false });

  return (
    <main className="flex min-h-svh flex-col px-edge">
      {isStorageSupported ? <Outlet /> : <StorageUnsupportedNotice />}
      {isStorageSupported && (
        <ActionDock addSource={collectionId ? { collectionId } : undefined} />
      )}
    </main>
  );
}
