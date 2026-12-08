import { describe, expect, it } from 'vitest';

import type { Source } from '#/features/sources/source.type';

import type {
  TagCanvasLabelNode,
  TagCanvasLayout,
  TagCanvasNode,
} from './tag-canvas.type';
import { layoutTagCanvas } from './tag-canvas-layout';

function withTags(id: string, tags: string[], palette?: string[]): Source {
  return { id, tags, palette, name: id } as Source;
}

// Sources `prefix-0` … `prefix-(count-1)`, each with the given tags.
function many(prefix: string, count: number, tags: string[]): Source[] {
  return Array.from({ length: count }, (_, index) =>
    withTags(`${prefix}-${String(index).padStart(2, '0')}`, tags),
  );
}

function labels(
  layout: TagCanvasLayout,
  kind: 'group' | 'tag',
): TagCanvasLabelNode[] {
  return layout.nodes.filter(
    (node): node is TagCanvasLabelNode =>
      node.type === 'label' && node.data.kind === kind,
  );
}

function distance(a: TagCanvasNode, b: TagCanvasNode): number {
  return Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);
}

function halfDiagonal(node: TagCanvasNode): number {
  return Math.hypot(node.width ?? 0, node.height ?? 0) / 2;
}

// A tag label and every card around it, as one circle.
function tagCluster(layout: TagCanvasLayout, tagNode: TagCanvasNode) {
  const members = layout.nodes.filter((node) =>
    node.id.startsWith(`${tagNode.id}/`),
  );
  const radius = Math.max(
    halfDiagonal(tagNode),
    ...members.map((node) => distance(tagNode, node) + halfDiagonal(node)),
  );
  return { center: tagNode, radius };
}

const MIXED_LIBRARY: Source[] = [
  ...many('a', 1, ['style:minimal']),
  ...many('b', 3, ['style:bold']),
  ...many('c', 7, ['style:organic']),
  ...many('d', 13, ['style:brutal']),
  ...many('e', 20, ['style:soft', 'mood:calm']),
  ...many('f', 2, ['handmade']),
  ...many('g', 5, ['retro']),
  ...many('h', 1, ['zine', 'mood:loud', 'style:minimal']),
];

describe('layoutTagCanvas', () => {
  it('is empty when no source has a tag', () => {
    expect(layoutTagCanvas([])).toEqual({ nodes: [], edges: [] });
    expect(layoutTagCanvas([withTags('a', [])])).toEqual({
      nodes: [],
      edges: [],
    });
  });

  it('shows a source with three tags once in each tag circle', () => {
    const layout = layoutTagCanvas([
      withTags('x', ['style:minimal', 'mood:calm', 'handmade']),
    ]);
    const copies = layout.nodes.filter(
      (node) => node.type === 'source' && node.data.source.id === 'x',
    );

    expect(copies).toHaveLength(3);
    expect(new Set(copies.map((node) => node.id)).size).toBe(3);
  });

  it('turns the 13th card of a tag into "+N"', () => {
    const twelve = layoutTagCanvas(many('s', 12, ['blue']));
    expect(twelve.nodes.filter((node) => node.type === 'source')).toHaveLength(
      12,
    );
    expect(twelve.nodes.some((node) => node.type === 'more')).toBe(false);

    const fifteen = layoutTagCanvas(many('s', 15, ['blue']));
    expect(fifteen.nodes.filter((node) => node.type === 'source')).toHaveLength(
      12,
    );
    expect(fifteen.nodes.find((node) => node.type === 'more')?.data).toEqual({
      tag: 'blue',
      count: 3,
    });
  });

  it('shows the first 12 cards by id', () => {
    const layout = layoutTagCanvas(many('s', 13, ['blue']).reverse());
    const shown = layout.nodes
      .filter((node) => node.type === 'source')
      .map((node) => node.data.source.id);

    expect(shown).toEqual(many('s', 12, []).map(({ id }) => id));
  });

  it('gives the same layout for the same sources in any order', () => {
    const shuffled = [...MIXED_LIBRARY].sort((a, b) =>
      b.id.localeCompare(a.id),
    );

    expect(layoutTagCanvas(shuffled)).toEqual(layoutTagCanvas(MIXED_LIBRARY));
  });

  it('does not read palettes, so a new palette moves nothing', () => {
    const before = layoutTagCanvas(MIXED_LIBRARY);
    const after = layoutTagCanvas(
      MIXED_LIBRARY.map((source) => ({ ...source, palette: ['#ff0000'] })),
    );

    expect(after.nodes.map((node) => node.position)).toEqual(
      before.nodes.map((node) => node.position),
    );
  });

  it('puts each group hub with its tags, and No group last and dimmed', () => {
    const layout = layoutTagCanvas(MIXED_LIBRARY);

    expect(
      labels(layout, 'group').map((node) => [
        node.data.text,
        node.data.isDimmed,
      ]),
    ).toEqual([
      ['mood', false],
      ['style', false],
      ['No group', true],
    ]);
    expect(labels(layout, 'tag').map((node) => node.data.text)).toContain(
      'minimal',
    );
  });

  it('places every tag on its own group ring, joined by one line', () => {
    const layout = layoutTagCanvas(MIXED_LIBRARY);
    const byId = new Map(layout.nodes.map((node) => [node.id, node]));

    for (const group of labels(layout, 'group')) {
      const ring = layout.edges
        .filter((edge) => edge.source === group.id)
        .map((edge) => distance(group, byId.get(edge.target)!));

      expect(ring.length).toBeGreaterThan(0);
      ring.forEach((radius) => expect(radius).toBeCloseTo(ring[0], 6));
      expect(ring[0]).toBeGreaterThan(0);
    }
    expect(layout.edges).toHaveLength(labels(layout, 'tag').length);
  });

  it('lets no cluster or hub overlap another', () => {
    const layout = layoutTagCanvas(MIXED_LIBRARY);
    const blobs = [
      ...labels(layout, 'tag').map((node) => tagCluster(layout, node)),
      ...labels(layout, 'group').map((node) => ({
        center: node,
        radius: halfDiagonal(node),
      })),
    ];

    blobs.forEach((a, i) =>
      blobs.slice(i + 1).forEach((b) => {
        expect(distance(a.center, b.center)).toBeGreaterThanOrEqual(
          a.radius + b.radius,
        );
      }),
    );
  });

  it('lays out a group with hundreds of tags', () => {
    const sources = Array.from({ length: 500 }, (_, index) =>
      withTags(`source-${index}`, [`tag-${index}`]),
    );

    const layout = layoutTagCanvas(sources);

    expect(labels(layout, 'tag')).toHaveLength(500);
  });

  it('keeps every card id and node id unique', () => {
    const layout = layoutTagCanvas(MIXED_LIBRARY);
    const ids = layout.nodes.map((node) => node.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('feeds a label the sources it stands for, past the card limit too', () => {
    const layout = layoutTagCanvas(MIXED_LIBRARY);
    const brutal = labels(layout, 'tag').find(
      (node) => node.data.text === 'brutal',
    );
    const mood = labels(layout, 'group').find(
      (node) => node.data.text === 'mood',
    );

    expect(brutal?.data.sourceIds).toHaveLength(13);
    expect(mood?.data.sourceIds).toHaveLength(21);
  });
});
