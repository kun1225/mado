import { Link } from '@tanstack/react-router';
import type { NodeProps } from '@xyflow/react';

import { parseTag } from '#/features/sources/source-tags';

import type { TagCanvasMoreNode } from '../tag-canvas.type';

/** The cards past the limit. The library grid, filtered to the tag, shows them all. */
export function TagCanvasMore({ data }: NodeProps<TagCanvasMoreNode>) {
  return (
    <Link
      to="/library"
      search={{ tags: data.tag }}
      className="pointer-events-auto flex size-full items-center justify-center rounded-md border border-dashed border-border bg-bg t-h-7 text-muted-fg transition-colors duration-base ease-standard hover:border-fg hover:text-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      +{data.count}
      <span className="sr-only">
        {` more tagged ${parseTag(data.tag).name}, in the library`}
      </span>
    </Link>
  );
}
