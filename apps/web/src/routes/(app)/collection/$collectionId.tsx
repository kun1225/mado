import { useRef } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';

import { Input } from '@repo/ui/input';
import { Separator } from '@repo/ui/separator';
import { toast } from '@repo/ui/sonner';

import { ScrollFade } from '#/components/scroll-fade';
import {
  useChildCollections,
  useCollection,
  useCreateCollection,
  useDeleteCollection,
  useUpdateCollection,
} from '#/features/collections/collection.hooks';
import { MAX_COLLECTION_NAME_LENGTH } from '#/features/collections/collection.type';
import {
  CollectionCard,
  CollectionCardSkeletons,
} from '#/features/collections/components/collection-card';
import { CollectionMenu } from '#/features/collections/components/collection-menu';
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
import { usePendingSites, useSources } from '#/features/sources/source.hooks';
import {
  useSourceDetail,
  useSourceTagFilter,
} from '#/features/sources/source-interaction.hooks';
import { filterSourcesByTags } from '#/features/sources/source-tags';
import { useIsFirstSyncRunning } from '#/features/sync/sync.hooks';

export const Route = createFileRoute('/(app)/collection/$collectionId')({
  component: CollectionPage,
  // A parent and its folder share sources. If the page is reused, the masonry slides the shared cards from their old spots, so start fresh per collection.
  remountDeps: ({ params }) => params.collectionId,
});

function CollectionPage() {
  const { collectionId } = Route.useParams();
  const navigate = useNavigate();
  const collectionQuery = useCollection(collectionId);
  const updateCollectionMutation = useUpdateCollection();
  const deleteCollectionMutation = useDeleteCollection();
  const createCollectionMutation = useCreateCollection();
  const childCollectionsQuery = useChildCollections(collectionId);
  const sourcesQuery = useSources(collectionId);
  const isFirstSyncRunning = useIsFirstSyncRunning();
  const pendingSites = usePendingSites(collectionId);
  const tagFilter = useSourceTagFilter();
  const { activeId } = useSourceDetail();
  const nameInputRef = useRef<HTMLInputElement>(null);

  // The store is browser-only, and on a new device the collection may still be
  // on its way: show the page shape instead of "Collection not found".
  if (collectionQuery.isPending || isFirstSyncRunning) {
    return <CollectionPageSkeleton />;
  }
  if (collectionQuery.isError) {
    return <CollectionMissing message="Unable to load this collection." />;
  }
  if (!collectionQuery.data) {
    return <CollectionMissing message="Collection not found." />;
  }

  const collection = collectionQuery.data;
  const allSources = sourcesQuery.data ?? [];
  const sources = filterSourcesByTags(allSources, tagFilter.selected, activeId);
  const collectionName = collection.name;

  function handleDelete() {
    deleteCollectionMutation.mutate(collectionId, {
      onSuccess: () => {
        void navigate({ to: '/library' });
      },
    });
  }

  function handleCreateChild() {
    createCollectionMutation.mutate(
      { parentId: collectionId },
      {
        onSuccess: (child) =>
          navigate({
            to: '/collection/$collectionId',
            params: { collectionId: child.id },
          }),
        onError: () => toast.error('Could not create the folder. Try again.'),
      },
    );
  }

  function handleNameBlur(event: React.FocusEvent<HTMLInputElement>) {
    const inputElement = event.currentTarget;
    const name = inputElement.value.trim();

    if (!name || name === collectionName) {
      inputElement.value = collectionName;
      updateCollectionMutation.reset();
      return;
    }

    updateCollectionMutation.mutate(
      { id: collectionId, input: { name } },
      {
        onError: () => {
          inputElement.value = collectionName;
        },
      },
    );
  }

  function handleNameKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.currentTarget.value = collectionName;
      event.currentTarget.blur();
    }
  }

  function handleRename() {
    requestAnimationFrame(() => nameInputRef.current?.focus());
  }

  return (
    <div className="flex min-h-svh flex-col pt-4 pb-24">
      <div className="flex h-11 items-center gap-1">
        <Link
          {...(collection.parentId
            ? {
                to: '/collection/$collectionId' as const,
                params: { collectionId: collection.parentId },
              }
            : { to: '/library' as const })}
          aria-label="Back"
          className="flex size-8 items-center justify-center rounded-md text-fg transition-colors hover:bg-muted"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={1.5} />
        </Link>

        <Input
          ref={nameInputRef}
          key={collectionName}
          defaultValue={collectionName}
          maxLength={MAX_COLLECTION_NAME_LENGTH}
          onBlur={handleNameBlur}
          onKeyDown={handleNameKeyDown}
          aria-invalid={updateCollectionMutation.isError}
          className="field-sizing-content h-8 w-auto border-transparent px-3 t-h-5"
        />

        <CollectionMenu
          collection={collection}
          onRename={handleRename}
          onDelete={handleDelete}
          isDeleting={deleteCollectionMutation.isPending}
          isDeleteError={deleteCollectionMutation.isError}
        />
      </div>

      {updateCollectionMutation.isError && (
        <p role="alert" className="mt-1 t-b-3 text-danger">
          Failed to update collection name.
        </p>
      )}

      <Separator className="mt-3" />

      <ScrollFade
        className="mb-5 pt-6 pb-1"
        contentClassName="flex flex-row gap-4 *:shrink-0"
      >
        <CollectionNewCard
          label="New folder"
          disabled={createCollectionMutation.isPending}
          onClick={handleCreateChild}
        />

        {childCollectionsQuery.isPending ? (
          <CollectionCardSkeletons />
        ) : (
          childCollectionsQuery.data?.map((child) => (
            <CollectionCard key={child.id} collection={child} />
          ))
        )}
      </ScrollFade>

      <TagFilter
        sources={sources}
        selected={tagFilter.selected}
        onChange={tagFilter.setSelected}
      />

      <SourceDropZone
        collectionId={collectionId}
        label={collectionName}
        className="flex grow flex-col"
      >
        {sourcesQuery.isPending ? (
          <SourceGridSkeleton />
        ) : sourcesQuery.isError ? (
          <p className="flex grow items-center justify-center py-6 t-b-3 text-danger">
            Unable to load the saves in this collection.
          </p>
        ) : sources.length > 0 || pendingSites.length > 0 ? (
          <SourceGrid sources={sources} pendingSites={pendingSites} />
        ) : allSources.length > 0 ? (
          <TagFilterEmpty onClear={() => tagFilter.setSelected([])} />
        ) : (
          <div className="flex grow items-center justify-center py-6">
            <SourcesEmptyState />
          </div>
        )}
      </SourceDropZone>
    </div>
  );
}

// *** CollectionPageSkeleton ***
/** Same layout as the loaded page, so content replaces it without a jump. */
function CollectionPageSkeleton() {
  return (
    <div aria-hidden className="flex min-h-svh flex-col pt-4 pb-24">
      <div className="flex h-11 items-center gap-1">
        <div className="size-8" />
        <div className="h-7 w-40 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      </div>

      <Separator className="mt-3" />

      <ScrollFade
        className="mb-5 pt-6 pb-1"
        contentClassName="flex flex-row gap-4 *:shrink-0"
      >
        <CollectionCardSkeletons />
      </ScrollFade>

      <SourceGridSkeleton />
    </div>
  );
}

// *** CollectionMissing ***
function CollectionMissing({ message }: { message: string }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-3 text-center">
      <p className="t-b-3 text-muted-fg">{message}</p>
      <Link to="/library" className="t-l-2 underline underline-offset-4">
        Back to library
      </Link>
    </div>
  );
}
