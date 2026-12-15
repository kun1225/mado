import type { Source } from '#/features/sources/source.type';
import {
  countTags,
  groupTagCounts,
  parseTag,
} from '#/features/sources/source-tags';
import type { SourceTagGroup } from '#/features/sources/source-tags.type';

import type {
  TagCanvasBox,
  TagCanvasCluster,
  TagCanvasEdge,
  TagCanvasLayout,
  TagCanvasNode,
  TagCanvasPoint,
} from './tag-canvas.type';

/** How far the board zooms in, so also how sharp a card's thumbnail must be. */
export const TAG_CANVAS_MAX_ZOOM = 2;
export const TAG_CANVAS_CARD_SIZE = 96;
export const TAG_CANVAS_TAG_LABEL_SIZE = 104;
export const TAG_CANVAS_GROUP_LABEL_SIZE = 152;

// Past this a circle gets too wide to read, and the library grid shows the rest.
const MAX_CARDS = 12;
const FIRST_RING_SLOTS = 6;
// A card's diagonal plus air, so two square cards never touch at any angle.
const RING_STEP = 140;
const CARD_HALF_DIAGONAL = (TAG_CANVAS_CARD_SIZE * Math.SQRT2) / 2;
const CLUSTER_GAP = 48;
const GROUP_GAP = 200;
// Wider than tall, like the screen the canvas opens on.
const ROW_WIDTH_RATIO = 2.4;
const TOP = -Math.PI / 2;

/**
 * Places every tag group as a hub with its tags on a ring around it, and the
 * cards of each tag in rings around the tag. Reads only ids and tags, never
 * palettes, so a palette that arrives later moves nothing.
 */
export function layoutTagCanvas(sources: Source[]): TagCanvasLayout {
  const sorted = [...sources].sort(byId);
  const groups = groupTagCounts(countTags(sorted));
  const clusters = groups.map((group) => layoutGroup(group, sorted));

  return placeGroupsInRows(clusters);
}

// *** byId ***
// Not localeCompare: the order must not change with the browser's language.
function byId(a: Source, b: Source): number {
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

// *** layoutGroup ***
function layoutGroup(
  group: SourceTagGroup,
  sources: Source[],
): TagCanvasCluster {
  const groupId = toGroupId(group.group);
  const tags = group.counts.map(({ tag }) =>
    layoutTag(
      tag,
      sources.filter((source) => source.tags.includes(tag)),
    ),
  );
  const radii = tags.map((tag) => tag.radius);
  const angles = ringAngles(radii);
  const ring = ringRadius(radii, angles);
  const centers = angles.map((angle) => polar(ring, angle));
  const groupSourceIds = sources
    .filter((source) =>
      group.counts.some(({ tag }) => source.tags.includes(tag)),
    )
    .map((source) => source.id);

  const label = labelNode({
    id: groupId,
    kind: 'group',
    text: group.group ?? 'No group',
    isDimmed: group.group === null,
    sourceIds: groupSourceIds,
    center: { x: 0, y: 0 },
  });
  const nodes = tags.flatMap((tag, index) =>
    tag.nodes.map((node) => moveNode(node, centers[index])),
  );
  const edges = tags.map((tag) => toEdge(groupId, tag.nodes[0].id));
  const box = boundingBox([
    { center: { x: 0, y: 0 }, radius: TAG_CANVAS_GROUP_LABEL_SIZE / 2 },
    ...centers.map((center, index) => ({ center, radius: radii[index] })),
  ]);

  return { nodes: [label, ...nodes], edges, radius: ring, box };
}

// *** layoutTag ***
function layoutTag(tag: string, sources: Source[]): TagCanvasCluster {
  const tagId = toTagId(tag);
  const shown = sources.slice(0, MAX_CARDS);
  const hiddenCount = sources.length - shown.length;
  const slots = ringSlots(shown.length + (hiddenCount > 0 ? 1 : 0));

  const label = labelNode({
    id: tagId,
    kind: 'tag',
    text: parseTag(tag).name,
    isDimmed: false,
    sourceIds: sources.map((source) => source.id),
    center: { x: 0, y: 0 },
  });
  const cards: TagCanvasNode[] = shown.map((source, index) => ({
    id: `${tagId}/source/${source.id}`,
    type: 'source',
    position: slots.points[index],
    width: TAG_CANVAS_CARD_SIZE,
    height: TAG_CANVAS_CARD_SIZE,
    data: { source },
  }));
  const more: TagCanvasNode[] =
    hiddenCount > 0
      ? [
          {
            id: `${tagId}/more`,
            type: 'more',
            position: slots.points[shown.length],
            width: TAG_CANVAS_CARD_SIZE,
            height: TAG_CANVAS_CARD_SIZE,
            data: { tag, count: hiddenCount },
          },
        ]
      : [];
  const radius = slots.rings * RING_STEP + CARD_HALF_DIAGONAL;

  return {
    nodes: [label, ...cards, ...more],
    edges: [],
    radius,
    box: { minX: -radius, minY: -radius, maxX: radius, maxY: radius },
  };
}

// *** ringSlots ***
// Ring k holds 6k cards. The last ring spreads its cards evenly, so a half
// full ring does not look lopsided.
function ringSlots(count: number): { points: TagCanvasPoint[]; rings: number } {
  const rings = ringsFor(count);
  const points = Array.from({ length: rings }, (_, ringIndex) => {
    const ring = ringIndex + 1;
    const before = (FIRST_RING_SLOTS * ((ring - 1) * ring)) / 2;
    const inRing = Math.min(ring * FIRST_RING_SLOTS, count - before);
    return Array.from({ length: inRing }, (__, slot) =>
      polar(ring * RING_STEP, TOP + (slot * 2 * Math.PI) / inRing),
    );
  }).flat();

  return { points, rings };
}

// *** ringsFor ***
// The first k rings hold 6 + 12 + … + 6k = 3k(k + 1) cards.
function ringsFor(count: number): number {
  return Math.ceil((-1 + Math.sqrt(1 + (4 * count) / 3)) / 2);
}

// *** ringAngles ***
// Each tag gets a slice of the ring as wide as its circle, so big tags get more room.
function ringAngles(radii: number[]): number[] {
  const widths = radii.map((radius) => 2 * radius + CLUSTER_GAP);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const starts = prefixSums(widths);

  return widths.map((width, index) => {
    const middle = starts[index] + width / 2 - widths[0] / 2;
    return TOP + (2 * Math.PI * middle) / total;
  });
}

// *** ringRadius ***
// The smallest ring on which no two tag circles touch and none covers the hub.
function ringRadius(radii: number[], angles: number[]): number {
  const clearHub =
    TAG_CANVAS_GROUP_LABEL_SIZE / 2 + Math.max(...radii) + CLUSTER_GAP;

  // Why a running max: a group with hundreds of tags has too many pairs to spread into Math.max.
  return radii.reduce(
    (largest, radius, i) =>
      radii.slice(i + 1).reduce((pairLargest, other, offset) => {
        const apart = Math.abs(angles[i] - angles[i + 1 + offset]);
        const angle = Math.min(apart, 2 * Math.PI - apart);
        const needed =
          (radius + other + CLUSTER_GAP) / (2 * Math.sin(angle / 2));
        return Math.max(pairLargest, needed);
      }, largest),
    clearHub,
  );
}

// *** placeGroupsInRows ***
// Groups keep their A–Z order, left to right, then on to the next row.
function placeGroupsInRows(clusters: TagCanvasCluster[]): TagCanvasLayout {
  const rows = splitIntoRows(clusters);
  const rowHeights = rows.map((row) => Math.max(...row.map(boxHeight)));
  const rowTops = prefixSums(rowHeights.map((height) => height + GROUP_GAP));

  const placed = rows.flatMap((row, rowIndex) => {
    const lefts = prefixSums(
      row.map((cluster) => boxWidth(cluster) + GROUP_GAP),
    );
    return row.map((cluster, index) =>
      moveCluster(cluster, {
        x: lefts[index] - cluster.box.minX,
        y:
          rowTops[rowIndex] +
          (rowHeights[rowIndex] - boxHeight(cluster)) / 2 -
          cluster.box.minY,
      }),
    );
  });

  return {
    nodes: placed.flatMap(({ nodes }) => nodes),
    edges: placed.flatMap(({ edges }) => edges),
  };
}

// *** moveCluster ***
function moveCluster(
  cluster: TagCanvasCluster,
  by: TagCanvasPoint,
): TagCanvasLayout {
  return {
    nodes: cluster.nodes.map((node) => moveNode(node, by)),
    edges: cluster.edges,
  };
}

// *** splitIntoRows ***
function splitIntoRows(clusters: TagCanvasCluster[]): TagCanvasCluster[][] {
  const area = clusters.reduce(
    (sum, cluster) => sum + boxWidth(cluster) * boxHeight(cluster),
    0,
  );
  const rowWidth = Math.max(
    ...clusters.map(boxWidth),
    Math.sqrt(area * ROW_WIDTH_RATIO),
  );

  return clusters.reduce<{ rows: TagCanvasCluster[][]; used: number }>(
    ({ rows, used }, cluster) => {
      const width = boxWidth(cluster);
      const last = rows.at(-1);
      if (last && used + width <= rowWidth) {
        return {
          rows: [...rows.slice(0, -1), [...last, cluster]],
          used: used + width + GROUP_GAP,
        };
      }
      return { rows: [...rows, [cluster]], used: width + GROUP_GAP };
    },
    { rows: [], used: 0 },
  ).rows;
}

// *** boxWidth ***
function boxWidth({ box }: TagCanvasCluster): number {
  return box.maxX - box.minX;
}

// *** boxHeight ***
function boxHeight({ box }: TagCanvasCluster): number {
  return box.maxY - box.minY;
}

// *** labelNode ***
function labelNode({
  id,
  kind,
  text,
  isDimmed,
  sourceIds,
  center,
}: {
  id: string;
  kind: 'group' | 'tag';
  text: string;
  isDimmed: boolean;
  sourceIds: string[];
  center: TagCanvasPoint;
}): TagCanvasNode {
  const size =
    kind === 'group' ? TAG_CANVAS_GROUP_LABEL_SIZE : TAG_CANVAS_TAG_LABEL_SIZE;

  return {
    id,
    type: 'label',
    position: center,
    width: size,
    height: size,
    data: { kind, text, isDimmed, sourceIds },
  };
}

// *** toEdge ***
function toEdge(groupId: string, tagId: string): TagCanvasEdge {
  return {
    id: `${groupId}->${tagId}`,
    source: groupId,
    target: tagId,
    type: 'straight',
  };
}

// *** toGroupId ***
// Group names never hold a slash, so "No group" can't clash with a real group.
function toGroupId(group: string | null): string {
  return group === null ? 'group/none' : `group:${group}`;
}

// *** toTagId ***
function toTagId(tag: string): string {
  return `tag:${tag}`;
}

// *** moveNode ***
function moveNode<T extends TagCanvasNode>(node: T, by: TagCanvasPoint): T {
  return {
    ...node,
    position: { x: node.position.x + by.x, y: node.position.y + by.y },
  };
}

// *** prefixSums ***
// Where each item starts when they are laid end to end.
function prefixSums(lengths: number[]): number[] {
  return lengths.map((_, index) =>
    lengths.slice(0, index).reduce((sum, length) => sum + length, 0),
  );
}

// *** polar ***
function polar(radius: number, angle: number): TagCanvasPoint {
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

// *** boundingBox ***
function boundingBox(
  circles: { center: TagCanvasPoint; radius: number }[],
): TagCanvasBox {
  return {
    minX: Math.min(...circles.map(({ center, radius }) => center.x - radius)),
    minY: Math.min(...circles.map(({ center, radius }) => center.y - radius)),
    maxX: Math.max(...circles.map(({ center, radius }) => center.x + radius)),
    maxY: Math.max(...circles.map(({ center, radius }) => center.y + radius)),
  };
}
