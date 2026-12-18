import {
  CanvasFreeIcons,
  Image01FreeIcons,
  ShuffleFreeIcons,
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

import { ActionDock } from '#/components/action-dock/action-dock';
import { ScrollFade } from '#/components/scroll-fade';
import { useIsSourceStorageSupported } from '#/features/sources/source.hooks';
import { StorageUnsupportedNotice } from '#/features/storage/components/storage-unsupported-notice';

export const Route = createFileRoute('/(app)/library')({
  // Each library lives on its own device, so Google would only ever see an empty one.
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: RouteComponent,
});

const DELETED_TAB = '/library/deleted';
const CANVAS_TAB = '/library/canvas';
const REVIEW_TAB = '/library/review';
const ALL_TAB = '/library';

const LIBRARY_ADD_SOURCE = { collectionId: null };

type TabPath =
  typeof ALL_TAB | typeof CANVAS_TAB | typeof REVIEW_TAB | typeof DELETED_TAB;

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
        {/* Four tabs are wider than a phone. */}
        <ScrollFade>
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
              value={REVIEW_TAB}
              icon={<HugeiconsIcon icon={ShuffleFreeIcons} />}
            >
              Review
            </LiquidTabsTrigger>
            <LiquidTabsTrigger
              value={DELETED_TAB}
              icon={<HugeiconsIcon icon={TrashFreeIcons} />}
            >
              Deleted
            </LiquidTabsTrigger>
          </LiquidTabsList>
        </ScrollFade>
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
  if (pathname.startsWith(REVIEW_TAB)) return REVIEW_TAB;
  return ALL_TAB;
}
