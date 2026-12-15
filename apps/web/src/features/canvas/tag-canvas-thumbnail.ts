import type { Source } from '#/features/sources/source.type';
import { isVideoMimeType } from '#/features/sources/source.type';
import { readMediaFile } from '#/features/sources/source-media';

import { TAG_CANVAS_CARD_SIZE, TAG_CANVAS_MAX_ZOOM } from './tag-canvas-layout';

const SCREEN_DENSITY = 2;
// As sharp as the card ever gets: zoomed all the way in, on a dense screen.
const THUMBNAIL_SIDE =
  TAG_CANVAS_CARD_SIZE * TAG_CANVAS_MAX_ZOOM * SCREEN_DENSITY;
const THUMBNAIL_TYPE = 'image/webp';
const THUMBNAIL_QUALITY = 0.9;

// A drawn copy would lose the motion or the sharpness.
const ORIGINAL_ONLY_TYPES = new Set(['image/gif', 'image/svg+xml']);
// The chunk names that mark a moving WebP, PNG or AVIF, always near the start.
const ANIMATION_MARK = /ANIM|acTL|avis/;
const HEADER_BYTES = 64 * 1024;
// All at once takes as long in total, but every picture then waits for the last one.
const MAX_DRAWING = 16;

type TagCanvasImageFile = Pick<
  Source,
  'mimeType' | 'sizeBytes' | 'width' | 'height'
> & { storageKey: string };

// Small copies only, for the whole session: a source shows once per tag, and
// coming back to the canvas must not decode every full image again.
const thumbnails = new Map<string, Promise<Blob | null>>();

/**
 * A small square crop of the source's image, or the original file when a copy
 * would lose something. A board holds hundreds of cards, and decoding each full
 * image takes gigabytes of memory and freezes every pan.
 */
export async function loadTagCanvasImage(
  file: TagCanvasImageFile,
): Promise<Blob> {
  // Sync can rewrite a file under the same key, with another size.
  const cacheKey = `${file.storageKey}:${file.sizeBytes}`;
  const task =
    thumbnails.get(cacheKey) ?? withDrawSlot(() => drawThumbnail(file));
  thumbnails.set(cacheKey, task);

  const thumbnail = await task.catch((error: unknown) => {
    // Forget a failure, so a later view can try again.
    thumbnails.delete(cacheKey);
    console.error(`Failed to shrink media file: ${file.storageKey}`, error);
    return null;
  });
  return thumbnail ?? readOriginal(file);
}

// *** withDrawSlot ***
let drawingCount = 0;
const waiting: (() => void)[] = [];

async function withDrawSlot<T>(draw: () => Promise<T>): Promise<T> {
  if (drawingCount < MAX_DRAWING) drawingCount += 1;
  else await new Promise<void>((resolve) => waiting.push(resolve));

  try {
    return await draw();
  } finally {
    // The slot goes straight to the next one, so the count only drops when no one waits.
    const next = waiting.shift();
    if (next) next();
    else drawingCount -= 1;
  }
}

// *** readOriginal ***
// OPFS loses the type, so `slice` adds it back.
async function readOriginal({
  storageKey,
  mimeType,
}: TagCanvasImageFile): Promise<Blob> {
  const stored = await readMediaFile(storageKey);
  return stored.slice(0, stored.size, mimeType);
}

// *** drawThumbnail ***
/** Null when the card must show the original file. */
async function drawThumbnail(image: TagCanvasImageFile): Promise<Blob | null> {
  const { mimeType, width, height } = image;
  if (typeof OffscreenCanvas === 'undefined') return null;
  if (isVideoMimeType(mimeType) || ORIGINAL_ONLY_TYPES.has(mimeType))
    return null;
  if (isSmall(width, height)) return null;

  const file = await readOriginal(image);
  if (await isAnimated(file)) return null;

  const bitmap = await createImageBitmap(file, toResize(width, height));
  try {
    return await drawSquare(bitmap);
  } finally {
    bitmap.close();
  }
}

// *** isSmall ***
function isSmall(width: number | null, height: number | null): boolean {
  return (
    width !== null &&
    height !== null &&
    Math.min(width, height) <= THUMBNAIL_SIDE
  );
}

// *** isAnimated ***
// A random match only means the card shows the original, so a loose search is enough.
async function isAnimated(file: Blob): Promise<boolean> {
  const header = await file.slice(0, HEADER_BYTES).arrayBuffer();
  return ANIMATION_MARK.test(new TextDecoder('latin1').decode(header));
}

// *** toResize ***
// Only the short side, so the browser keeps the shape.
function toResize(
  width: number | null,
  height: number | null,
): ImageBitmapOptions {
  if (width === null || height === null) return {};
  return {
    resizeQuality: 'high',
    ...(width < height
      ? { resizeWidth: THUMBNAIL_SIDE }
      : { resizeHeight: THUMBNAIL_SIDE }),
  };
}

// *** drawSquare ***
// The same part that `object-cover` shows in a square card.
async function drawSquare(bitmap: ImageBitmap): Promise<Blob> {
  const canvas = new OffscreenCanvas(THUMBNAIL_SIDE, THUMBNAIL_SIDE);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser cannot draw a thumbnail.');

  const { x, y, side } = toCenterSquare(bitmap.width, bitmap.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    bitmap,
    x,
    y,
    side,
    side,
    0,
    0,
    THUMBNAIL_SIDE,
    THUMBNAIL_SIDE,
  );
  return canvas.convertToBlob({
    type: THUMBNAIL_TYPE,
    quality: THUMBNAIL_QUALITY,
  });
}

// *** toCenterSquare ***
function toCenterSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}

export { isAnimated, toCenterSquare, toResize };
