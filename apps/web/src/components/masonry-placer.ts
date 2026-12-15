import type {
  MasonryPlacement,
  MasonryPlacer,
  MasonryPoint,
} from './masonry.type';

const SLIDE_DURATION = 400;

/**
 * Places every child of `container` after `sizer` in columns as wide as
 * `sizer`, and slides the ones that move.
 *
 * Heights come from a ResizeObserver, never from reading the DOM: a read after
 * a write forces a layout, and with thousands of items that froze the page.
 */
export function createMasonryPlacer(
  container: HTMLElement,
  sizer: HTMLElement,
  gutter: number,
): MasonryPlacer {
  const heights = new Map<Element, number>();
  const points = new Map<Element, MasonryPoint>();
  let columnWidth = 0;
  let columnCount = 1;

  const observer = new ResizeObserver((entries) => {
    const sizerEntry = entries.find(({ target }) => target === sizer);
    const isResized = sizerEntry !== undefined;
    if (isResized) {
      columnWidth = sizerEntry.borderBoxSize[0].inlineSize;
      columnCount = toColumnCount(container.clientWidth, columnWidth, gutter);
    }

    for (const { target, borderBoxSize } of entries) {
      // A removed item reports 0 once before `update` forgets it.
      if (target !== sizer && target.isConnected)
        heights.set(target, borderBoxSize[0].blockSize);
    }

    // A new column width moves everything, and sliding along with a window drag looks broken.
    place({ isInstant: isResized });
  });
  observer.observe(sizer);

  function update() {
    const items = toItems(container, sizer);
    forgetRemoved(new Set(items));
    items.filter((item) => !heights.has(item)).forEach(observeItem);
    place({ isInstant: false });
  }

  // *** forgetRemoved ***
  function forgetRemoved(current: ReadonlySet<Element>) {
    for (const item of heights.keys()) {
      if (current.has(item)) continue;
      observer.unobserve(item);
      heights.delete(item);
      points.delete(item);
    }
  }

  // *** observeItem ***
  // Known from now on, so a second update before its size arrives does not observe it again.
  function observeItem(item: Element) {
    heights.set(item, 0);
    observer.observe(item);
  }

  // *** place ***
  function place({ isInstant }: { isInstant: boolean }) {
    if (columnWidth === 0) return;

    const items = toItems(container, sizer);
    const { slots, height } = toMasonryPlacement(
      items.map((item) => heights.get(item) ?? 0),
      columnCount,
      gutter,
    );
    const screen = isInstant ? null : toScreenRange(container);

    items.forEach((item, index) => {
      const { column, top } = slots[index];
      const left = column * (columnWidth + gutter);
      const previous = points.get(item);
      if (previous?.left === left && previous.top === top) return;

      // In percent, so a resize moves the columns before this runs again.
      item.style.left = `calc((100% + ${gutter}px) * ${column / columnCount})`;
      item.style.top = `${top}px`;
      points.set(item, { left, top });

      if (previous && screen && isNearScreen(screen, previous.top, top))
        slide(item, previous.left - left, previous.top - top);
    });

    container.style.height = `${height}px`;
  }

  return { update, destroy: () => observer.disconnect() };
}

// *** toMasonryPlacement ***
// Item by item across the columns, not into the shortest one, so the order reads left to right.
function toMasonryPlacement(
  heights: number[],
  columnCount: number,
  gutter: number,
): MasonryPlacement {
  const columnHeights = Array.from({ length: columnCount }, () => 0);
  const slots = heights.map((height, index) => {
    const column = index % columnCount;
    const top = columnHeights[column];
    columnHeights[column] += height + gutter;
    return { column, top };
  });

  return { slots, height: Math.max(0, ...columnHeights) };
}

// *** toColumnCount ***
function toColumnCount(
  containerWidth: number,
  columnWidth: number,
  gutter: number,
): number {
  return Math.max(
    1,
    Math.round((containerWidth + gutter) / (columnWidth + gutter)),
  );
}

// *** toItems ***
function toItems(container: HTMLElement, sizer: HTMLElement): HTMLElement[] {
  return ([...container.children] as HTMLElement[]).filter(
    (child) => child !== sizer,
  );
}

// *** toScreenRange ***
/** The part of the container on screen, with one screen of room on each side. */
function toScreenRange(container: HTMLElement) {
  const { top } = container.getBoundingClientRect();
  return { from: -top - window.innerHeight, to: -top + 2 * window.innerHeight };
}

// *** isNearScreen ***
// Deleting one card moves every card after it, and thousands of animations no one sees are slow.
function isNearScreen(
  { from, to }: { from: number; to: number },
  ...tops: number[]
): boolean {
  return tops.some((top) => top >= from && top <= to);
}

// *** slide ***
// `add`, so a move during another slide goes on from where the item is now.
function slide(item: HTMLElement, x: number, y: number) {
  item.animate(
    [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
    { duration: SLIDE_DURATION, easing: 'ease', composite: 'add' },
  );
}

export { toColumnCount, toMasonryPlacement };
