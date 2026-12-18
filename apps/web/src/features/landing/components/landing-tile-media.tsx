import { cn } from '@repo/ui/cn';

import type { LandingTileMediaProps } from '#/features/landing/landing.type';
import { usePrefersReducedMotion } from '#/hooks/use-prefers-reduced-motion';

/** A saved source as it looks in the library: the media, rounded, at its own aspect ratio. */
export function LandingTileMedia({
  tile,
  loading = 'lazy',
  className,
}: LandingTileMediaProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const classes = cn(
    'block size-full rounded-md bg-muted object-cover select-none',
    className,
  );

  if (tile.kind === 'video') {
    // Muted and inline, or browsers won't autoplay it. Still with reduced motion.
    return (
      <video
        src={tile.src}
        muted
        loop
        playsInline
        autoPlay={!prefersReducedMotion}
        preload="metadata"
        aria-hidden
        className={classes}
      />
    );
  }

  return (
    <img
      src={tile.src}
      alt=""
      draggable={false}
      loading={loading}
      decoding="async"
      className={classes}
    />
  );
}
