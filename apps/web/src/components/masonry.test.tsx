import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Masonry } from './masonry';

const COLUMN_WIDTH = 100;
const GUTTER = 10;

// jsdom has no layout, so the test says how big each element is.
class FakeResizeObserver {
  static current: FakeResizeObserver;

  readonly observed = new Set<Element>();

  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.current = this;
  }

  observe(element: Element) {
    this.observed.add(element);
  }

  unobserve(element: Element) {
    this.observed.delete(element);
  }

  disconnect() {
    this.observed.clear();
  }

  fire(sizes: [Element, { width?: number; height?: number }][]) {
    const entries = sizes.map(([target, { width = 0, height = 0 }]) => ({
      target,
      borderBoxSize: [{ inlineSize: width, blockSize: height }],
    }));
    act(() =>
      this.callback(
        entries as unknown as ResizeObserverEntry[],
        this as unknown as ResizeObserver,
      ),
    );
  }
}

const animate = vi.fn();

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  Element.prototype.animate = animate;
  // Two columns: 100 + 10 + 100.
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(210);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  animate.mockReset();
});

describe('Masonry', () => {
  it('places each item once its size is known', () => {
    const { list, item } = renderItems(['a', 'b', 'c']);

    expect(item('c').style.top).toBe('60px');
    expect(item('c').style.left).toBe('calc(0% + 0px)');
    expect(item('b').style.left).toBe('calc(50% + 5px)');
    expect(list.style.height).toBe('120px');
    expect(animate).not.toHaveBeenCalled();
  });

  it('slides the items that move after one is removed', () => {
    const { rerenderItems, item } = renderItems(['a', 'b', 'c']);
    rerenderItems(['b', 'c']);

    expect(item('b').style.left).toBe('calc(0% + 0px)');
    expect(animate.mock.contexts).toEqual([item('b'), item('c')]);
    expect(animate.mock.calls[0][0][0]).toEqual({
      transform: 'translate(110px, 0px)',
    });
  });

  it('moves items far from the screen without a slide', () => {
    const ids = Array.from({ length: 200 }, (_, index) => `item-${index}`);
    const { rerenderItems, item } = renderItems(ids);
    rerenderItems(ids.slice(1));

    expect(animate.mock.contexts).toContain(item('item-1'));
    expect(animate.mock.contexts).not.toContain(item('item-199'));
    expect(item('item-199').style.top).toBe('5940px');
  });

  it('moves everything at once when the window is resized', () => {
    const { list, item } = renderItems(['a', 'b', 'c']);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(100);
    FakeResizeObserver.current.fire([
      [list.children[0], { width: COLUMN_WIDTH }],
    ]);

    expect(item('b').style.top).toBe('60px');
    expect(animate).not.toHaveBeenCalled();
  });

  it('makes room when an item grows', () => {
    const { item } = renderItems(['a', 'b', 'c']);
    FakeResizeObserver.current.fire([[item('a'), { height: 80 }]]);

    expect(item('c').style.top).toBe('90px');
  });

  it('stops watching an item that is gone', () => {
    const { rerenderItems, item } = renderItems(['a', 'b']);
    const removed = item('a');
    rerenderItems(['b']);

    expect(FakeResizeObserver.current.observed.has(removed)).toBe(false);
  });
});

// *** renderItems ***
function renderItems(ids: string[]) {
  const toGrid = (shown: string[]) => (
    <Masonry items={shown} getKey={(id) => id} gutter={GUTTER}>
      {(id) => <span data-testid={id}>{id}</span>}
    </Masonry>
  );
  const view = render(toGrid(ids));
  const list = view.getByRole('list');
  const item = (id: string) => view.getByTestId(id).closest('li')!;

  FakeResizeObserver.current.fire([
    [list.children[0], { width: COLUMN_WIDTH }],
    ...ids.map(
      (id) => [item(id), { height: 50 }] as [Element, { height: number }],
    ),
  ]);

  return {
    list,
    item,
    rerenderItems: (shown: string[]) => view.rerender(toGrid(shown)),
  };
}
