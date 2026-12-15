import type { NodeTypes } from '@xyflow/react';
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';

import { useSettingsTheme } from '#/features/settings/settings-theme.hooks';
import { SourceDetailDialog } from '#/features/sources/components/source-detail-dialog';
import { useSourceDetail } from '#/features/sources/source-interaction.hooks';

import { useFillMissingPalettes, useTagCanvas } from '../tag-canvas.hooks';
import type { TagCanvasEdge, TagCanvasNode } from '../tag-canvas.type';
import { TAG_CANVAS_MAX_ZOOM } from '../tag-canvas-layout';

import { TagCanvasEmpty } from './tag-canvas-empty';
import { TagCanvasLabel } from './tag-canvas-label-node';
import { TagCanvasMore } from './tag-canvas-more-node';
import { TagCanvasSourceCard } from './tag-canvas-source-node';

// Outside the component: React Flow warns and remounts every node when this object changes.
const NODE_TYPES = {
  label: TagCanvasLabel,
  source: TagCanvasSourceCard,
  more: TagCanvasMore,
} satisfies NodeTypes;

// Layout positions are node centers.
const NODE_ORIGIN: [number, number] = [0.5, 0.5];
// A string: React Flow 13 reads a bare number as pixels.
const FIT_VIEW_OPTIONS = { padding: '48px', maxZoom: 1 } as const;
const PRO_OPTIONS = { hideAttribution: true } as const;
const MIN_ZOOM = 0.05;

/** Every tagged source, grouped by tag. Look only: pan and zoom, nothing moves or saves. */
export function TagCanvas() {
  const detail = useSourceDetail();
  const canvas = useTagCanvas(detail.activeId);
  useFillMissingPalettes(canvas.sources);

  // The store is browser-only, so the first paint has no data yet.
  if (canvas.isPending) return <div className="flex-1" />;

  if (canvas.isError) {
    return (
      <p className="flex flex-1 items-center justify-center py-6 t-b-3 text-danger">
        Unable to load your library.
      </p>
    );
  }

  return (
    <>
      {canvas.nodes.length === 0 ? (
        <TagCanvasEmpty />
      ) : (
        <TagCanvasBoard nodes={canvas.nodes} edges={canvas.edges} />
      )}

      <SourceDetailDialog
        sources={canvas.dialogSources}
        activeId={detail.activeId}
        onActiveIdChange={detail.setActiveId}
      />
    </>
  );
}

// *** TagCanvasBoard ***
function TagCanvasBoard({
  nodes,
  edges,
}: {
  nodes: TagCanvasNode[];
  edges: TagCanvasEdge[];
}) {
  const { preference } = useSettingsTheme();

  return (
    <div className="relative mt-4 min-h-[480px] flex-1 overflow-hidden rounded-lg bg-muted/40 ring-1 ring-border ring-inset">
      <ReactFlowProvider>
        <ReactFlow<TagCanvasNode, TagCanvasEdge>
          className="absolute! inset-0"
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          nodeOrigin={NODE_ORIGIN}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          onlyRenderVisibleElements
          fitView
          fitViewOptions={FIT_VIEW_OPTIONS}
          minZoom={MIN_ZOOM}
          maxZoom={TAG_CANVAS_MAX_ZOOM}
          // Like the planned project canvas: scroll pans, pinch or Cmd/Ctrl + scroll zooms.
          panOnScroll
          zoomOnDoubleClick={false}
          forceColorMode={preference === 'system' ? undefined : preference}
          proOptions={PRO_OPTIONS}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1.5}
            color="var(--color-border)"
          />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
