import type { NodeProps } from '@xyflow/react';

import { useMediaObjectUrl } from '#/features/sources/source.hooks';
import type { Source } from '#/features/sources/source.type';
import { isVideoMimeType } from '#/features/sources/source.type';
import { useSourceDetail } from '#/features/sources/source-interaction.hooks';

import type { TagCanvasSourceNode } from '../tag-canvas.type';

/** A square crop of the source. A click opens the same detail dialog as the library grid. */
export function TagCanvasSourceCard({
  data: { source },
}: NodeProps<TagCanvasSourceNode>) {
  const { setActiveId } = useSourceDetail();

  return (
    // React Flow turns pointer events off on nodes that can't be dragged or selected.
    <button
      type="button"
      title={source.name}
      aria-label={`Open ${source.name}`}
      onClick={() => void setActiveId(source.id)}
      className="pointer-events-auto flex size-full cursor-zoom-in items-center justify-center overflow-hidden rounded-md bg-muted shadow-sm ring-1 ring-border transition-[scale] duration-base ease-standard ring-inset focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97]"
    >
      <TagCanvasThumbnail source={source} />
    </button>
  );
}

// *** TagCanvasThumbnail ***
function TagCanvasThumbnail({ source }: { source: Source }) {
  const objectUrl = useMediaObjectUrl(
    source.storageKey,
    source.mimeType,
    source.sizeBytes,
  );

  if (objectUrl === null) {
    return (
      <span className="line-clamp-3 px-2 text-center t-l-4 wrap-break-word text-muted-fg">
        {source.name}
      </span>
    );
  }

  if (isVideoMimeType(source.mimeType)) {
    return (
      // Half a second in, like the palette, because the first frame is often black.
      <video
        src={`${objectUrl}#t=0.5`}
        muted
        playsInline
        preload="metadata"
        aria-hidden
        className="pointer-events-none size-full object-cover"
      />
    );
  }

  return (
    <img
      src={objectUrl}
      alt=""
      draggable={false}
      className="pointer-events-none size-full object-cover"
    />
  );
}
