import {
  CanvasFreeIcons,
  Image01FreeIcons,
  TrashFreeIcons,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  createFileRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';

import {
  LiquidTabs,
  LiquidTabsList,
  LiquidTabsTrigger,
} from '@repo/ui/liquid-tabs';
import { Separator } from '@repo/ui/separator';

import { ActionDock } from '#/components/action-dock';
import { useIsSourceStorageSupported } from '#/features/sources/source.hooks';
import { StorageUnsupportedNotice } from '#/features/storage/components/storage-unsupported-notice';

export const Route = createFileRoute('/(app)/library')({
  // Each library lives on its own device, so Google would only ever see an empty one.
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: RouteComponent,
});

const DELETED_TAB = '/library/deleted';
const CANVAS_TAB = '/library/canvas';
const ALL_TAB = '/library';

const LIBRARY_ADD_SOURCE = { collectionId: null };

type TabPath = typeof ALL_TAB | typeof CANVAS_TAB | typeof DELETED_TAB;

function RouteComponent() {
  const navigate = useNavigate();
  const isStorageSupported = useIsSourceStorageSupported();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const activeTab = toActiveTab(pathname);

  function handleTabChange(value: TabPath) {
    void navigate({ to: value });
  }

  return (
    <main className="flex min-h-svh flex-col px-edge pt-4 pb-24">
      <LiquidTabs value={activeTab} onValueChange={handleTabChange}>
        <LiquidTabsList>
          <LiquidTabsTrigger
            value={ALL_TAB}
            icon={<HugeiconsIcon icon={Image01FreeIcons} />}
          >
            All
          </LiquidTabsTrigger>
          <LiquidTabsTrigger
            value={CANVAS_TAB}
            icon={<HugeiconsIcon icon={CanvasFreeIcons} />}
          >
            Canvas
          </LiquidTabsTrigger>
          <LiquidTabsTrigger
            value={DELETED_TAB}
            icon={<HugeiconsIcon icon={TrashFreeIcons} />}
          >
            Deleted
          </LiquidTabsTrigger>
        </LiquidTabsList>
      </LiquidTabs>

      <Separator className="mt-3" />

      {isStorageSupported ? <Outlet /> : <StorageUnsupportedNotice />}
      {isStorageSupported && (
        <ActionDock
          addSource={activeTab === ALL_TAB ? LIBRARY_ADD_SOURCE : undefined}
        />
      )}
    </main>
  );
}

// *** toActiveTab ***
function toActiveTab(pathname: string): TabPath {
  if (pathname.startsWith(DELETED_TAB)) return DELETED_TAB;
  if (pathname.startsWith(CANVAS_TAB)) return CANVAS_TAB;
  return ALL_TAB;
}
