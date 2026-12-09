import { useNavigate } from '@tanstack/react-router';

import { toast } from '@repo/ui/sonner';

import { ScrollFade } from '#/components/scroll-fade';
import {
  useChildCollections,
  useCreateCollection,
} from '#/features/collections/collection.hooks';
import {
  CollectionCard,
  CollectionCardSkeletons,
} from '#/features/collections/components/collection-card';
import { CollectionNewCard } from '#/features/collections/components/collection-new-card';
import { SourceDropZone } from '#/features/sources/components/source-drop-zone';
import {
  SourceGrid,
  SourceGridSkeleton,
} from '#/features/sources/components/source-grid';
import { SourcesEmptyState } from '#/features/sources/components/sources-empty-state';
import {
  TagFilter,
  TagFilterEmpty,
} from '#/features/sources/components/tag-filter';
import {
  useAllSources,
  usePendingSites,
} from '#/features/sources/source.hooks';
import {
  useSourceDetail,
  useSourceTagFilter,
} from '#/features/sources/source-interaction.hooks';
import { filterSourcesByTags } from '#/features/sources/source-tags';
import { useIsFirstSyncRunning } from '#/features/sync/sync.hooks';

export function LibraryView() {
  const navigate = useNavigate();
  const collectionsQuery = useChildCollections(null);
  const createCollectionMutation = useCreateCollection();
  const sourcesQuery = useAllSources();
  const isFirstSyncRunning = useIsFirstSyncRunning();
  const pendingSites = usePendingSites();
  const tagFilter = useSourceTagFilter();
  const { activeId } = useSourceDetail();
  const allSources = sourcesQuery.data ?? [];
  const sources = filterSourcesByTags(allSources, tagFilter.selected, activeId);

  function handleCreateCollection() {
    createCollectionMutation.mutate(undefined, {
      onSuccess: (collection) =>
        navigate({
          to: '/collection/$collectionId',
          params: { collectionId: collection.id },
        }),
      onError: () => toast.error('Could not create the collection. Try again.'),
    });
  }

  return (
    <>
      <ScrollFade
        className="mb-5 pt-6 pb-1"
        contentClassName="flex flex-row gap-4 *:shrink-0"
      >
        <CollectionNewCard
          disabled={createCollectionMutation.isPending}
          onClick={handleCreateCollection}
        />

        {collectionsQuery.isPending || isFirstSyncRunning ? (
          <CollectionCardSkeletons />
        ) : (
          collectionsQuery.data?.map((collection) => (
            <CollectionCard key={collection.id} collection={collection} />
          ))
        )}
      </ScrollFade>

      <TagFilter
        sources={sources}
        selected={tagFilter.selected}
        onChange={tagFilter.setSelected}
      />

      <SourceDropZone
        collectionId={null}
        label="Library"
        className="flex flex-1 flex-col"
      >
        {/* The store is browser-only, and a new device waits for its first sync, so show a skeleton instead of flashing "Nothing here yet". */}
        {sourcesQuery.isPending || isFirstSyncRunning ? (
          <SourceGridSkeleton />
        ) : sourcesQuery.isError ? (
          <p className="flex flex-1 items-center justify-center py-6 t-b-3 text-danger">
            Unable to load your library.
          </p>
        ) : sources.length > 0 || pendingSites.length > 0 ? (
          <SourceGrid
            sources={sources}
            pendingSites={pendingSites}
            showCollection
          />
        ) : allSources.length > 0 ? (
          <TagFilterEmpty onClear={() => tagFilter.setSelected([])} />
        ) : (
          <div className="flex flex-1 items-center justify-center py-6">
            <SourcesEmptyState />
          </div>
        )}
      </SourceDropZone>
    </>
  );
}
