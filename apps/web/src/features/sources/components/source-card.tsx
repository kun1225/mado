import { useEffect, useRef, useState } from 'react';
import { Delete02Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@repo/ui/button';
import { cn } from '@repo/ui/cn';

import { useFontFaces } from '#/features/sources/font.hooks';
import {
  DEFAULT_FONT_SAMPLE,
  FONT_CARD_RATIO,
  toCoverFace,
  toFontFaceStyle,
} from '#/features/sources/font-source';
import type { FontSourceContent } from '#/features/sources/font-source.type';
import { useMediaObjectUrl } from '#/features/sources/source.hooks';
import type {
  Source,
  SourceCaptionPosition,
} from '#/features/sources/source.type';
import { isVideoMimeType } from '#/features/sources/source.type';
import type { ToggleSelectOptions } from '#/features/sources/source-interaction.hooks';
import { toTextCardTitle } from '#/features/sources/text-source';
import type { TextSourceContent } from '#/features/sources/text-source.type';
import { useInView } from '#/hooks/use-in-view';
import { usePrefersReducedMotion } from '#/hooks/use-prefers-reduced-motion';

import { SourceFontFooter } from './source-font-footer';

// One screen above and below, so media is ready before it scrolls in.
// Outside this box a card is "far" and its media unmounts.
const NEAR_VIEWPORT = { rootMargin: '100% 0px', threshold: 0 };

// Half visible, so a sliver at the edge doesn't start playback.
const PLAYING_VIEWPORT = { rootMargin: '0px', threshold: 0.5 };

export function SourceCard({
  source,
  collectionName,
  captionPosition = 'overlay',
  isCompressing = false,
  deletion,
  selection,
  onOpen,
}: {
  source: Source;
  collectionName?: string;
  captionPosition?: SourceCaptionPosition;
  isCompressing?: boolean;
  deletion: {
    isPending?: boolean;
    onDelete: () => void;
  };
  selection: {
    isSelected: boolean;
    isActive: boolean;
    onToggle: (options: ToggleSelectOptions) => void;
  };
  onOpen?: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const isNear = useInView(cardRef, NEAR_VIEWPORT);

  const aspectRatio = source.font ? FONT_CARD_RATIO : toAspectRatio(source, 1);

  // The detail dialog flies from this box, so it holds only the media, never the caption below.
  const frameProps = {
    ref: cardRef,
    'data-source-card': source.id,
    // A text card grows with its text instead.
    style: source.text ? undefined : { aspectRatio },
    'aria-busy': isCompressing,
    className: cn(
      'group relative overflow-hidden rounded-md select-none',
      'transition-[box-shadow,scale] duration-base ease-standard',
      // Only the open trigger shrinks the card, not the checkbox or delete.
      'has-[[data-slot=source-open]:active]:scale-[0.97]',
      selection.isSelected && 'ring-2 ring-fg ring-offset-2 ring-offset-bg',
      // The browser skips drawing a card off screen, but Tab and find in page still reach it.
      // Not for text: its height comes from its content, which a skipped card does not have.
      !source.text && '[content-visibility:auto]',
    ),
  };

  const frame = (
    <>
      <SourceCardBody
        source={source}
        isNear={isNear}
        isCompressing={isCompressing}
      />

      {isCompressing && (
        <SourceCardLoading label={`Optimizing ${source.name}`} />
      )}

      {selection.isActive && (
        <button
          type="button"
          aria-hidden
          tabIndex={-1}
          onClick={(event) => selection.onToggle({ isRange: event.shiftKey })}
          className="absolute inset-0 z-10 cursor-pointer"
        />
      )}

      {!selection.isActive && onOpen && (
        <button
          type="button"
          data-slot="source-open"
          aria-label={`Open ${source.name}`}
          onClick={onOpen}
          className="absolute inset-0 z-10 cursor-zoom-in"
        />
      )}

      <SourceCardCheckbox
        fileName={source.name}
        isSelected={selection.isSelected}
        isSelectionMode={selection.isActive}
        onToggle={selection.onToggle}
      />

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${source.name}`}
        disabled={deletion.isPending}
        onClick={deletion.onDelete}
        className="absolute top-1 right-1 z-20 border-bg/80 bg-fg/40 text-bg/80 opacity-0 transition-[opacity,background-color,backdrop-filter] delay-[0s,0s,150ms] duration-[150ms,150ms,0s] group-hover:opacity-100 group-hover:backdrop-blur-xs group-hover:delay-0 hover:bg-bg/70 hover:text-danger focus-visible:opacity-100 focus-visible:backdrop-blur-xs focus-visible:delay-0 pointer-coarse:pointer-events-none"
      >
        <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.5} />
      </Button>
    </>
  );

  if (captionPosition === 'below') {
    return (
      <figure>
        <div {...frameProps}>{frame}</div>
        <SourceCardCaption source={source} />
      </figure>
    );
  }

  return (
    <figure {...frameProps}>
      {frame}

      {/* A font card's footer already shows its name, so the hover caption would cover it twice. */}
      {!source.font && (
        <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-4">
          {/* Decoration only, so a far card goes without: it is a third of the card's elements. */}
          {isNear && <SourceCardProgressBlur />}

          <div className="relative px-2 pt-1 pb-1.5 opacity-0 transition-opacity duration-base ease-standard group-focus-within:opacity-100 group-hover:opacity-100">
            <p className="truncate t-l-3 text-bg">{source.name}</p>

            {collectionName !== undefined && (
              <p className="truncate t-l-4 text-bg/70">{collectionName}</p>
            )}
          </div>
        </figcaption>
      )}
    </figure>
  );
}

// *** toAspectRatio ***
function toAspectRatio(source: Source, fallback: number): number {
  return source.width && source.height
    ? source.width / source.height
    : fallback;
}

// *** SourceCardLoading ***
/** Shared with the pending website card, so every card waits the same way. */
function SourceCardLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-fg/30 backdrop-blur-xs"
    >
      <span
        aria-hidden
        className="size-6 animate-spin rounded-full border-2 border-bg border-t-transparent motion-reduce:animate-none"
      />
    </div>
  );
}

// *** SourceCardCaption ***
/** The name gives way first, so the site stays readable. */
function SourceCardCaption({ source }: { source: Source }) {
  const origin = source.site?.domain;

  return (
    <figcaption className="flex min-w-0 items-baseline gap-1 px-0.5 pt-1.5 t-l-3">
      <span className="min-w-0 truncate">{source.name}</span>
      {origin && (
        <span className="max-w-1/2 shrink-0 truncate text-muted-fg">
          — {origin}
        </span>
      )}
    </figcaption>
  );
}

// *** SourceCardBody ***
function SourceCardBody({
  source,
  isNear,
  isCompressing,
}: {
  source: Source;
  isNear: boolean;
  isCompressing: boolean;
}) {
  if (source.font) {
    return (
      <SourceCardFontTile source={source} font={source.font} isNear={isNear} />
    );
  }

  if (source.text) {
    return (
      <SourceCardTextTile
        source={source}
        text={source.text}
        isNear={isNear}
        isCompressing={isCompressing}
      />
    );
  }

  return (
    <SourceCardFile
      source={source}
      isNear={isNear}
      isCompressing={isCompressing}
    />
  );
}

// *** SourceCardFontTile ***
/**
 * White with a hairline, a fixed shape, the sentence centered and a footer: a
 * text card is muted paper that grows with its text, so the two never look alike.
 * Only the cover style loads, and only near the screen.
 */
function SourceCardFontTile({
  source,
  font,
  isNear,
}: {
  source: Source;
  font: FontSourceContent;
  isNear: boolean;
}) {
  const cover = toCoverFace(font);
  const { family, failed } = useFontFaces(source.id, [cover], isNear);
  const sentence = font.sample ?? DEFAULT_FONT_SAMPLE;

  return (
    <div className="absolute inset-0 flex flex-col rounded-md border border-border bg-white text-fg dark:bg-bg">
      {/* The app font stands in while loading, so the card never changes shape. */}
      <div className="flex min-h-0 flex-1 items-center px-5">
        <p
          style={family ? toFontFaceStyle(family, cover) : undefined}
          className={cn(
            'line-clamp-3 py-[0.15em] text-pretty wrap-break-word',
            sentence.length > 40 ? 't-h-7' : 't-h-5',
          )}
        >
          {sentence}
        </p>
      </div>
      <SourceFontFooter name={source.name} font={font} failed={failed} />
    </div>
  );
}

// *** SourceCardTextTile ***
// Used until the thumbnail's size is known, close to most photos.
const THUMBNAIL_FALLBACK_RATIO = 4 / 3;

/** The thumbnail is inset with corners parallel to the card's, like the frame in the Mado logo. */
function SourceCardTextTile({
  source,
  text,
  isNear,
  isCompressing,
}: {
  source: Source;
  text: TextSourceContent;
  isNear: boolean;
  isCompressing: boolean;
}) {
  const thumbnailRatio = toAspectRatio(source, THUMBNAIL_FALLBACK_RATIO);

  return (
    <div className="flex flex-col bg-muted">
      {/* Padding sits outside the clamp, or the cut line shows through it. */}
      <div className="p-5">
        <p className="line-clamp-4 t-h-7 text-pretty wrap-break-word">
          {toTextCardTitle(text, source.name)}
        </p>
      </div>

      {source.storageKey !== null && (
        <div
          style={{ aspectRatio: thumbnailRatio }}
          className="relative mx-1.5 -mt-1.5 mb-1.5 overflow-hidden rounded-[calc(var(--radius-md)-0.375rem)]"
        >
          <SourceCardFile
            source={source}
            isNear={isNear}
            isCompressing={isCompressing}
          />
        </div>
      )}
    </div>
  );
}

// *** SourceCardFile ***
/** Stays mounted while the media comes and goes, so it remembers a failed file. */
function SourceCardFile({
  source,
  isNear,
  isCompressing,
}: {
  source: Source;
  isNear: boolean;
  isCompressing: boolean;
}) {
  // A blob URL changes on every remount, so the file is keyed by what's stored.
  const fileKey = `${source.storageKey}:${source.sizeBytes}`;
  const [failedFileKey, setFailedFileKey] = useState<string | null>(null);

  // The original may be a format this browser can't play, and its file is
  // deleted the moment the compressed one takes over.
  if (isCompressing && isVideoMimeType(source.mimeType)) {
    return <div className="size-full animate-pulse bg-muted" />;
  }

  if (failedFileKey === fileKey) {
    return (
      <p
        role="alert"
        className="flex size-full items-center justify-center bg-muted p-2 text-center t-b-4 text-muted-fg"
      >
        This video format can't be played in this browser.
      </p>
    );
  }

  // Without a stored file there is nothing heavy to unload.
  if (!isNear || source.storageKey === null) {
    return <SourceCardBackdrop source={source} isVisible />;
  }

  return (
    <SourceCardMedia
      source={source}
      onUnplayable={() => setFailedFileKey(fileKey)}
    />
  );
}

// *** SourceCardBackdrop ***
/**
 * Absolute, so it keeps the card's size and can sit under fading media.
 * A website shows its name and domain, which costs nothing to render.
 */
function SourceCardBackdrop({
  source,
  isVisible,
}: {
  source: Source;
  isVisible: boolean;
}) {
  const isWebsite = source.kind === 'website';

  return (
    <div
      aria-hidden={!isWebsite}
      className={cn(
        'pointer-events-none absolute inset-0 transition-opacity duration-slow ease-standard motion-reduce:transition-none',
        !isWebsite && 'bg-muted/50',
        isVisible ? 'opacity-100' : 'opacity-0',
      )}
    >
      {isWebsite && (
        <div className="flex size-full min-h-40 flex-col justify-end bg-muted p-4">
          {source.site?.domain && (
            <p className="truncate t-b-4 text-muted-fg">{source.site.domain}</p>
          )}
          <p className="mt-1 line-clamp-2 t-l-2">{source.name}</p>
        </div>
      )}
    </div>
  );
}

// *** SourceCardMedia ***
function SourceCardMedia({
  source,
  onUnplayable,
}: {
  source: Source;
  onUnplayable: () => void;
}) {
  const objectUrl = useMediaObjectUrl(
    source.storageKey,
    source.mimeType,
    source.sizeBytes,
  );

  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const isLoaded = objectUrl !== null && loadedUrl === objectUrl;

  const mediaClass = cn(
    'relative size-full object-cover transition-opacity duration-slow ease-standard motion-reduce:transition-none',
    isLoaded ? 'opacity-100' : 'opacity-0',
  );

  return (
    <>
      <SourceCardBackdrop source={source} isVisible={!isLoaded} />

      {objectUrl !== null &&
        (isVideoMimeType(source.mimeType) ? (
          <SourceCardVideo
            src={objectUrl}
            className={mediaClass}
            onReady={() => setLoadedUrl(objectUrl)}
            onError={onUnplayable}
          />
        ) : (
          <img
            src={objectUrl}
            alt={source.kind === 'image' ? source.name : ''}
            onLoad={() => setLoadedUrl(objectUrl)}
            className={mediaClass}
          />
        ))}
    </>
  );
}

// *** SourceCardVideo ***
function SourceCardVideo({
  src,
  className,
  onReady,
  onError,
}: {
  src: string;
  className: string;
  onReady: () => void;
  onError: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const isVisible = useInView(videoRef, PLAYING_VIEWPORT);
  const prefersReducedMotion = usePrefersReducedMotion();

  // Set here, not as a prop, so the cleanup can clear it: a removed <video>
  // keeps its decoder until garbage collection, and Chrome caps how many a
  // page may hold. A prop would not come back after StrictMode reruns this.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.src = src;

    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [src]);

  // `src` is a dependency because a new file resets the element to paused.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!isVisible || prefersReducedMotion) {
      video.pause();
      return;
    }

    // `play()` rejects when a pause or unmount interrupts it, which is expected while scrolling.
    video.play().catch(() => undefined);
  }, [isVisible, prefersReducedMotion, src]);

  // The ref is null after unmount, so the release above can't count as a failure.
  function handleError() {
    if (videoRef.current) onError();
  }

  return (
    <video
      ref={videoRef}
      muted
      loop
      playsInline
      preload="auto"
      onLoadedData={onReady}
      onError={handleError}
      className={className}
    />
  );
}

// *** SourceCardCheckbox ***
function SourceCardCheckbox({
  fileName,
  isSelected,
  isSelectionMode,
  onToggle,
}: {
  fileName: string;
  isSelected: boolean;
  isSelectionMode: boolean;
  onToggle: (options: ToggleSelectOptions) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isSelected}
      aria-label={`Select ${fileName}`}
      onClick={(event) => onToggle({ isRange: event.shiftKey })}
      className={cn(
        'absolute top-1 left-1 z-20 mt-0.5 flex size-7 items-center justify-center rounded-full border outline-none',
        'transition-[opacity,background-color,border-color,color,backdrop-filter] ease-standard',
        'delay-[0s,0s,0s,0s,var(--poise-duration-base)] duration-[var(--poise-duration-base),var(--poise-duration-base),var(--poise-duration-base),var(--poise-duration-base),0s]',
        'group-hover:delay-0 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:delay-0',
        isSelected
          ? 'border-fg bg-fg text-bg'
          : 'border-bg/70 bg-fg/40 text-transparent group-hover:backdrop-blur-xs hover:bg-bg/40 focus-visible:backdrop-blur-xs',
        isSelectionMode
          ? cn('opacity-100', !isSelected && 'backdrop-blur-xs delay-0')
          : 'opacity-0 group-hover:opacity-100',
      )}
    >
      <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.5} />
    </button>
  );
}

// *** SourceCardProgressBlur ***
/**
 * Each layer blurs more and shows lower down. Together they go from sharp to
 * blurry, so the label stays readable without a hard edge across the media.
 */
const BLUR_LAYERS = [
  'group-focus-within:backdrop-blur-[1px] group-hover:backdrop-blur-[1px] [mask-image:linear-gradient(to_bottom,transparent_0%,black_16.7%)]',
  'group-focus-within:backdrop-blur-[2px] group-hover:backdrop-blur-[2px] [mask-image:linear-gradient(to_bottom,transparent_16.7%,black_33.3%)]',
  'group-focus-within:backdrop-blur-[4px] group-hover:backdrop-blur-[4px] [mask-image:linear-gradient(to_bottom,transparent_33.3%,black_50%)]',
  'group-focus-within:backdrop-blur-[6px] group-hover:backdrop-blur-[6px] [mask-image:linear-gradient(to_bottom,transparent_50%,black_66.7%)]',
  'group-focus-within:backdrop-blur-[8px] group-hover:backdrop-blur-[8px] [mask-image:linear-gradient(to_bottom,transparent_66.7%,black_83.3%)]',
  'group-focus-within:backdrop-blur-[12px] group-hover:backdrop-blur-[12px] [mask-image:linear-gradient(to_bottom,transparent_83.3%,black_100%)]',
];

// The blur is on only while a layer shows: Chrome keeps a GPU layer per blurred element, even at
// opacity 0, and a full grid had thousands. The delay keeps it until the fade out ends.
// The checkbox and the delete button do the same.
const LAYER_BASE =
  'ease-standard absolute inset-0 opacity-0 transition-[opacity,backdrop-filter] delay-[0s,var(--poise-duration-base)] duration-[var(--poise-duration-base),0s] group-focus-within:opacity-100 group-focus-within:delay-0 group-hover:opacity-100 group-hover:delay-0';

/**
 * Change these and the gradient rebuilds itself.
 * - `alpha`: how dark the very bottom gets.
 * - `curve`: a CSS cubic-bezier. A lower first pair keeps the tint longer.
 * - `steps`: fewer stops show bands, more stops cost bytes.
 */
const TINT = {
  alpha: 0.5,
  curve: [0.07, 0.04, 0.6, 1],
  steps: 25,
} as const;

const TINT_GRADIENT = buildEasedTint(TINT);

function SourceCardProgressBlur() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {BLUR_LAYERS.map((layer) => (
        <div key={layer} className={`${LAYER_BASE} ${layer}`} />
      ))}

      <div className={LAYER_BASE} style={{ backgroundImage: TINT_GRADIENT }} />
    </div>
  );
}

// *** buildEasedTint ***
/**
 * A straight fade shows a faint band, because the eye does not see brightness
 * change evenly. Easing only the alpha keeps the tint near the label, then drops it fast.
 */
function buildEasedTint({ alpha, curve, steps }: typeof TINT): string {
  const stops = Array.from({ length: steps }, (_, index) => {
    const position = index / (steps - 1);
    const opacity = alpha * (1 - sampleCurve(curve, position));

    return `rgb(0 0 0 / ${(opacity * 100).toFixed(2)}%) ${(position * 100).toFixed(1)}%`;
  });

  return `linear-gradient(to top, ${stops.join(', ')})`;
}

// *** sampleCurve ***
type Curve = readonly [number, number, number, number];

/** Newton's method is close enough after a few passes for gentle curves. */
function sampleCurve([p1x, p1y, p2x, p2y]: Curve, x: number): number {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  let t = x;
  for (let pass = 0; pass < 8; pass += 1) {
    const error = ((ax * t + bx) * t + cx) * t - x;
    if (Math.abs(error) < 1e-6) break;

    const slope = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(slope) < 1e-6) break;

    t -= error / slope;
  }

  return ((ay * t + by) * t + cy) * t;
}

export { SourceCardCaption, SourceCardLoading };
