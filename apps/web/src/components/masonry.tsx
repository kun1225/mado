import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '@repo/ui/cn';

import type { MasonryPlacer } from './masonry.type';
import { createMasonryPlacer } from './masonry-placer';

const ENTER_DELAY = 267;

const GUTTER = 10;

const COLUMN_CLASS = cn(
  'w-[calc((100%-10px)/2)] md:w-[calc((100%-20px)/3)] lg:w-[calc((100%-30px)/4)] xl:w-[calc((100%-40px)/5)] 2xl:w-[calc((100%-50px)/6)]',
);

/**
 * `columnClassName` sets only the width, and must leave room for the gaps
 * between columns: 4 columns with a 10px gap need `w-[calc((100%-30px)/4)]`,
 * because 3 gaps sit between 4 columns.
 */
export function Masonry<TItem>({
  items,
  getKey,
  children,
  columnClassName = COLUMN_CLASS,
  gutter = GUTTER,
}: {
  items: TItem[];
  getKey: (item: TItem) => string;
  children: (item: TItem) => ReactNode;
  columnClassName?: string;
  gutter?: number;
}) {
  const containerRef = useRef<HTMLUListElement>(null);
  const sizerRef = useRef<HTMLLIElement>(null);
  const placerRef = useRef<MasonryPlacer | null>(null);

  const keys = items.map(getKey);
  const [seenKeys, setSeenKeys] = useState<ReadonlySet<string>>(
    () => new Set(keys),
  );

  const enteringKeys = keys.filter((key) => !seenKeys.has(key));
  // A string, so `useEffect` reruns only when the entering keys change.
  const enteringSignature = enteringKeys.join('\n');

  useEffect(() => {
    if (enteringKeys.length === 0) return;

    const timer = setTimeout(() => {
      setSeenKeys((seen) => new Set([...seen, ...enteringKeys]));
    }, ENTER_DELAY);

    return () => clearTimeout(timer);
  }, [enteringSignature]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const sizer = sizerRef.current;
    if (!container || !sizer) return;

    const placer = createMasonryPlacer(container, sizer, gutter);
    placerRef.current = placer;

    return () => placer.destroy();
  }, [gutter]);

  // After the effect above, which makes a new placer that knows no items yet.
  useLayoutEffect(() => placerRef.current?.update(), [items, gutter]);

  return (
    <ul
      ref={containerRef}
      className="relative transition-opacity duration-slow ease-standard starting:opacity-0"
    >
      <li ref={sizerRef} aria-hidden className={columnClassName} />

      {items.map((item) => {
        const key = getKey(item);

        return (
          <li key={key} className={cn('absolute', columnClassName)}>
            <div
              className={cn(
                'transition-[opacity,filter] duration-slow ease-standard',
                seenKeys.has(key)
                  ? 'opacity-100 blur-none'
                  : 'opacity-0 blur-md',
              )}
            >
              {children(item)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
