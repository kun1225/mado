import { describe, expect, it } from 'vitest';

import { toColumnCount, toMasonryPlacement } from './masonry-placer';

describe('toMasonryPlacement', () => {
  it('fills the columns from left to right, not the shortest one', () => {
    const { slots } = toMasonryPlacement([300, 50, 50, 50], 2, 10);

    expect(slots).toEqual([
      { column: 0, top: 0 },
      { column: 1, top: 0 },
      { column: 0, top: 310 },
      { column: 1, top: 60 },
    ]);
  });

  it('is as tall as the tallest column, with its gap', () => {
    expect(toMasonryPlacement([300, 50, 50], 2, 10).height).toBe(370);
  });

  it('has no height with no items', () => {
    expect(toMasonryPlacement([], 3, 10)).toEqual({ slots: [], height: 0 });
  });
});

describe('toColumnCount', () => {
  it('counts the columns and the gaps between them', () => {
    expect(toColumnCount(1420, 276, 10)).toBe(5);
  });

  it('is not thrown off by the rounded container width', () => {
    expect(toColumnCount(1419, 276.2, 10)).toBe(5);
  });

  it('is never 0', () => {
    expect(toColumnCount(100, 300, 10)).toBe(1);
  });
});
