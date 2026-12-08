import type { Edge, Node } from '@xyflow/react';

import type { Source } from '#/features/sources/source.type';

/** A group hub or a tag circle. `sourceIds` feed its gradient. */
export type TagCanvasLabelData = {
  kind: 'group' | 'tag';
  text: string;
  /** "No group" is dimmed, like in Settings → Tags. */
  isDimmed: boolean;
  sourceIds: string[];
  /** Added after layout, so a palette that arrives never moves a node. */
  gradient?: string;
};

export type TagCanvasSourceData = { source: Source };

/** Stands for the cards past the limit, and links to the library filtered by `tag`. */
export type TagCanvasMoreData = { tag: string; count: number };

export type TagCanvasLabelNode = Node<TagCanvasLabelData, 'label'>;
export type TagCanvasSourceNode = Node<TagCanvasSourceData, 'source'>;
export type TagCanvasMoreNode = Node<TagCanvasMoreData, 'more'>;

/** `position` is the node's center: the canvas uses `nodeOrigin` [0.5, 0.5]. */
export type TagCanvasNode =
  TagCanvasLabelNode | TagCanvasSourceNode | TagCanvasMoreNode;

export type TagCanvasEdge = Edge<Record<string, never>, 'straight'>;

export type TagCanvasLayout = {
  nodes: TagCanvasNode[];
  edges: TagCanvasEdge[];
};

export type TagCanvasPoint = { x: number; y: number };

export type TagCanvasBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

/** A tag circle or a group hub with its tags, laid out around its own center (0, 0). */
export type TagCanvasCluster = TagCanvasLayout & {
  radius: number;
  box: TagCanvasBox;
};
