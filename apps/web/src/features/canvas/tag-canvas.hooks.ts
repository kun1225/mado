import { useEffect, useMemo, useState } from 'react';

import {
  useAllSources,
  useSaveSourcePalette,
} from '#/features/sources/source.hooks';
import type { Source } from '#/features/sources/source.type';
import { createMediaUrl } from '#/features/sources/source-media-url';
import { readSourcePalette } from '#/features/sources/source-palette';

import type { TagCanvasNode } from './tag-canvas.type';
import { toLabelGradient } from './tag-canvas-gradient';
import { layoutTagCanvas } from './tag-canvas-layout';
import { loadTagCanvasImage } from './tag-canvas-thumbnail';

const NO_SOURCES: Source[] = [];

/**
 * The canvas of every tagged source. Sources with no tags have no place on it.
 * `openId` is the source in the detail dialog: it stays in `dialogSources`, so
 * removing its last tag does not close the dialog mid-edit.
 */
export function useTagCanvas(openId: string | null) {
  const sourcesQuery = useAllSources();
  const allSources = sourcesQuery.data ?? NO_SOURCES;
  const sources = useMemo(
    () => allSources.filter((source) => source.tags.length > 0),
    [allSources],
  );
  const dialogSources = useMemo(
    () =>
      allSources.filter(
        (source) => source.tags.length > 0 || source.id === openId,
      ),
    [allSources, openId],
  );
  const layout = useMemo(() => layoutTagCanvas(sources), [sources]);
  const nodes = useMemo(
    () => withGradients(layout.nodes, sources),
    [layout, sources],
  );

  return {
    isPending: sourcesQuery.isPending,
    isError: sourcesQuery.isError,
    sources,
    dialogSources,
    nodes,
    edges: layout.edges,
  };
}

// *** withGradients ***
// After layout, so a palette that arrives repaints a label without moving it.
function withGradients(
  nodes: TagCanvasNode[],
  sources: Source[],
): TagCanvasNode[] {
  const palettes = new Map(
    sources.map((source) => [source.id, source.palette ?? []]),
  );

  return nodes.map((node) =>
    node.type === 'label'
      ? {
          ...node,
          data: {
            ...node.data,
            gradient: toLabelGradient(
              node.data.sourceIds.map((id) => palettes.get(id) ?? []),
            ),
          },
        }
      : node,
  );
}

/**
 * Works out missing palettes for the shown sources, one at a time, so the
 * labels fill with color without a burst of file reads. Leaving the page stops it.
 */
export function useFillMissingPalettes(sources: Source[]) {
  const { mutate: savePalette } = useSaveSourcePalette();
  // A file that can't be read is skipped, or it would be tried forever.
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set());
  const next = sources.find(
    (source) => needsPalette(source) && !failedIds.has(source.id),
  );
  const id = next?.id;
  const storageKey = next?.storageKey ?? null;
  const fileName = next?.fileName ?? '';
  const mimeType = next?.mimeType ?? '';

  useEffect(() => {
    if (id === undefined || storageKey === null) return;
    let isCurrent = true;
    const markFailed = () =>
      setFailedIds((previous) => new Set([...previous, id]));

    readSourcePalette({ storageKey, fileName, mimeType })
      .then((palette) => {
        if (isCurrent) {
          savePalette({ id, storageKey, palette }, { onError: markFailed });
        }
      })
      .catch((error: unknown) => {
        console.error(`Failed to read the colors of "${fileName}"`, error);
        if (isCurrent) markFailed();
      });

    return () => {
      isCurrent = false;
    };
  }, [id, storageKey, fileName, mimeType, savePalette]);
}

// *** needsPalette ***
// A font has no media file, so it never gets a palette.
function needsPalette(source: Source): boolean {
  return source.palette === undefined && source.storageKey !== null;
}

/** The picture a card shows: a small copy, or the original file when it must (see `loadTagCanvasImage`). */
export function useTagCanvasMediaUrl(source: Source): string | null {
  const { storageKey, mimeType, sizeBytes, width, height } = source;
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (storageKey === null) return;
    let createdUrl: string | undefined;
    let isCancelled = false;

    loadTagCanvasImage({ storageKey, mimeType, sizeBytes, width, height })
      .then(createMediaUrl)
      .then((url) => {
        createdUrl = url;
        if (isCancelled) URL.revokeObjectURL(url);
        else setObjectUrl(url);
      })
      .catch((error: unknown) => {
        console.error(`Failed to read media file: ${storageKey}`, error);
      });

    return () => {
      isCancelled = true;
      setObjectUrl(null);
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [storageKey, mimeType, sizeBytes, width, height]);

  return objectUrl;
}
