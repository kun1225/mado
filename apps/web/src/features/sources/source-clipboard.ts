import type { Source } from './source.type';
import { isVideoMimeType } from './source.type';
import { readMediaFile } from './source-media';
import { readVideoFrame } from './source-video-frame';

const PNG_TYPE = 'image/png';

const COPY_BLOCKED =
  'Your browser blocked the clipboard. Allow it for this site and try again.';
const PICTURE_UNREADABLE = 'Could not read this image, so it was not copied.';

/**
 * Puts the source's picture on the clipboard as a PNG, the only image type browsers accept there.
 * Call it right inside the click or key press. Nothing may be awaited before
 * the `ClipboardItem`, or Safari no longer sees the press and refuses.
 */
export async function writeSourceImage(
  source: Source,
  video: HTMLVideoElement | null,
): Promise<void> {
  const png = renderPng(source, video);

  try {
    await navigator.clipboard.write([new ClipboardItem({ [PNG_TYPE]: png })]);
  } catch (cause) {
    // Browsers report a failed picture as a clipboard error too, so ask the picture first.
    await png.catch((error: unknown) => {
      throw new Error(PICTURE_UNREADABLE, { cause: error });
    });
    throw new Error(COPY_BLOCKED, { cause });
  }
}

/** The clipboard holds one image, so only a single source with a stored picture can be copied. */
export function findCopyableSource(sources: Source[]): Source | null {
  const [source] = sources;

  return sources.length === 1 && hasPicture(source) ? source : null;
}

/** A website's or text's picture is its thumbnail. A font never has one. */
export function hasPicture(source: Source): boolean {
  return source.storageKey !== null;
}

// *** renderPng ***
async function renderPng(
  source: Source,
  video: HTMLVideoElement | null,
): Promise<Blob> {
  // Drawn before any await, because a playing video moves on.
  if (video && hasFrame(video)) {
    return toPng(video, video.videoWidth, video.videoHeight);
  }
  if (source.storageKey === null) throw new Error('This source has no file.');

  const stored = await readMediaFile(source.storageKey);
  // OPFS keeps no type, and an SVG only loads with one.
  const file = stored.slice(0, stored.size, source.mimeType);

  return isVideoMimeType(source.mimeType)
    ? renderVideoFile(file)
    : renderImageFile(file);
}

// *** hasFrame ***
function hasFrame(video: HTMLVideoElement): boolean {
  return video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
}

// *** renderVideoFile ***
async function renderVideoFile(file: Blob): Promise<Blob> {
  const frame = await readVideoFrame(file, { alpha: true });
  if (!frame) throw new Error('The video has no picture.');

  return toPng(frame, frame.width, frame.height);
}

// *** renderImageFile ***
// Through <img>, because it never runs an SVG's scripts, and it draws the first frame of a GIF.
async function renderImageFile(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    return await toPng(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// *** toPng ***
async function toPng(
  picture: CanvasImageSource,
  width: number,
  height: number,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser cannot draw this image.');

  context.drawImage(picture, 0, 0, width, height);
  return canvas.convertToBlob({ type: PNG_TYPE });
}
