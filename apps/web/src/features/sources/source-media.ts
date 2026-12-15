import { downloadZip } from 'client-zip';

import { getDesktopBridge } from '#/features/desktop/desktop-bridge';
import type { MadoDesktopBridge } from '#/features/desktop/desktop-bridge.type';
import {
  getAccountDirectory,
  getGuestDirectory,
} from '#/features/storage/storage-directory';

import { FONT_FILE_ACCEPT } from './font-source';
import type { FontSourceContent, FontSourceFace } from './font-source.type';
import type { SiteSourcePreview } from './site-source.type';
import type { Source } from './source.type';
import { detectFileKind } from './source.type';
import { TEXT_FILE_ACCEPT, toTextMimeType } from './text-source';

const MEDIA_DIRECTORY = 'media';

const MAX_IMAGE_SIDE = 2560;
const MAX_VIDEO_SIDE = 1920;

const IMAGE_OUTPUT_TYPE = 'image/webp';
const IMAGE_OUTPUT_QUALITY = 0.85;
const VIDEO_OUTPUT_TYPE = 'video/mp4';

// Drawing GIFs or SVGs on a canvas would lose the animation or the sharpness.
const UNTOUCHED_IMAGE_TYPES = new Set(['image/gif', 'image/svg+xml']);

export const isMediaStorageSupported =
  getDesktopBridge() !== undefined ||
  (typeof navigator !== 'undefined' &&
    'storage' in navigator &&
    typeof navigator.storage.getDirectory === 'function');

// Small enough that one IPC message never holds a big video in memory twice.
const DESKTOP_WRITE_CHUNK_BYTES = 8 * 1024 * 1024;

const SITES_API = `${import.meta.env.VITE_API_ORIGIN ?? 'http://localhost:4000'}/api/v1/sites`;

const SITE_PREVIEW_UNREACHABLE =
  'Could not reach the Mado server. Check your internet and try again.';
const SITE_PREVIEW_FAILED =
  'Could not load this website. It may be down or blocking previews.';
// Keyed by the `error` code the API returns.
const SITE_PREVIEW_ERRORS: Record<string, string> = {
  'invalid-url':
    'This link is not valid. Copy the full address, starting with http:// or https://.',
  'url-not-allowed':
    'This link points to a private or local address, so it cannot be saved.',
};

export async function fetchSitePreview(
  url: string,
): Promise<SiteSourcePreview> {
  const response = await fetch(`${SITES_API}/preview`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  }).catch((error: unknown) => {
    throw new Error(SITE_PREVIEW_UNREACHABLE, { cause: error });
  });
  if (!response.ok) throw new Error(await readSitePreviewError(response));
  return (await response.json()) as SiteSourcePreview;
}

// *** readSitePreviewError ***
async function readSitePreviewError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const code =
    body && typeof body === 'object' && 'error' in body ? body.error : null;
  return (
    (typeof code === 'string' && SITE_PREVIEW_ERRORS[code]) ||
    SITE_PREVIEW_FAILED
  );
}

// Only hosts that allow CORS and that our API is known to return.
const SITE_VIDEO_HOSTS = new Set(['video.twimg.com']);

/** Unlike images, the browser downloads this itself: the host allows CORS. */
export async function downloadSiteVideo(url: string): Promise<File> {
  if (!SITE_VIDEO_HOSTS.has(new URL(url).hostname)) {
    throw new Error('Unsupported video host.');
  }
  // video.twimg.com answers 403 when the Referer is another site.
  const response = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Could not download the video.');
  const video = await response.blob();
  if (video.type !== 'video/mp4') throw new Error('Invalid video.');
  return new File([video], 'video.mp4', { type: video.type });
}

/** The API downloads the image for us, because the browser cannot (CORS). */
export async function fetchSiteImage(url: string): Promise<File> {
  const response = await fetch(`${SITES_API}/image`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) throw new Error('Could not download the website image.');
  const image = await response.blob();
  if (!image.type.startsWith('image/')) {
    throw new Error('Invalid website image.');
  }
  return new File([image], `og-image.${image.type.split('/')[1]}`, {
    type: image.type,
  });
}

async function getMediaDirectory(): Promise<FileSystemDirectoryHandle> {
  const account = await getAccountDirectory();
  return account.getDirectoryHandle(MEDIA_DIRECTORY, { create: true });
}

export async function writeMediaFile(key: string, file: File): Promise<void> {
  const bridge = getDesktopBridge();
  if (bridge) return writeDesktopMediaFile(bridge, key, file);

  const directory = await getMediaDirectory();
  const handle = await directory.getFileHandle(key, { create: true });
  const writable = await handle.createWritable();

  try {
    await writable.write(file);
    await writable.close();
  } catch (error) {
    await writable.abort();
    throw new Error(`Failed to store "${file.name}" on this device.`, {
      cause: error,
    });
  }
}

export async function readMediaFile(key: string): Promise<File> {
  if (getDesktopBridge()) return readDesktopMediaFile(key);

  const directory = await getMediaDirectory();
  const handle = await directory.getFileHandle(key);
  return handle.getFile();
}

/** Reads a guest's file while an account is open. Never creates the folder, so the guest library stays as it was. */
export async function readGuestMediaFile(key: string): Promise<File> {
  const guest = await getGuestDirectory();
  const directory = await guest.getDirectoryHandle(MEDIA_DIRECTORY);
  const handle = await directory.getFileHandle(key);
  return handle.getFile();
}

export async function deleteMediaFile(key: string): Promise<void> {
  const bridge = getDesktopBridge();
  if (bridge) return bridge.media.remove(key);

  const directory = await getMediaDirectory();

  try {
    await directory.removeEntry(key);
  } catch (error) {
    if ((error as DOMException).name !== 'NotFoundError') throw error;
  }
}

// *** writeDesktopMediaFile ***
// The main process only shows the file under its real name once every chunk is in.
async function writeDesktopMediaFile(
  bridge: MadoDesktopBridge,
  key: string,
  file: File,
): Promise<void> {
  const writeId = await bridge.media.beginWrite(key);

  try {
    for (
      let offset = 0;
      offset < file.size;
      offset += DESKTOP_WRITE_CHUNK_BYTES
    ) {
      const chunk = file.slice(offset, offset + DESKTOP_WRITE_CHUNK_BYTES);
      await bridge.media.appendChunk(writeId, await chunk.arrayBuffer());
    }
    await bridge.media.finishWrite(writeId);
  } catch (error) {
    await bridge.media.abortWrite(writeId).catch(() => undefined);
    throw new Error(`Failed to store "${file.name}" on this device.`, {
      cause: error,
    });
  }
}

// *** readDesktopMediaFile ***
async function readDesktopMediaFile(key: string): Promise<File> {
  const response = await fetch(toDesktopMediaUrl(key));

  if (!response.ok) throw new DOMException(key, 'NotFoundError');
  return new File([await response.blob()], key);
}

// *** toDesktopMediaUrl ***
// The host is fixed and the key is in the path, because a host is lower-cased and keys are not.
function toDesktopMediaUrl(key: string): string {
  return `mado-media://media/${encodeURIComponent(key)}`;
}

export async function downloadSource(source: Source): Promise<void> {
  // The text is the source; its stored file is only the thumbnail.
  if (source.text) {
    const { body, format, fileName } = source.text;
    saveBlobToDevice(
      new Blob([body], { type: toTextMimeType(format) }),
      fileName,
    );
    return;
  }
  if (source.font) return downloadFont(source.font);
  if (!source.storageKey) throw new Error('This source has no file.');
  const file = await readMediaFile(source.storageKey);
  saveBlobToDevice(file.slice(0, file.size, source.mimeType), source.fileName);
}

// *** downloadFont ***
// One style is just its file. A family comes as one zip, so the browser asks once.
async function downloadFont({
  family,
  faces,
}: FontSourceContent): Promise<void> {
  if (faces.length === 1) return downloadFontFace(faces[0]);
  const files = await Promise.all(
    faces.map(async (face) => ({
      name: face.fileName,
      input: await readMediaFile(face.storageKey),
    })),
  );
  saveBlobToDevice(await downloadZip(files).blob(), `${family}.zip`);
}

export async function downloadFontFace(face: FontSourceFace): Promise<void> {
  const file = await readMediaFile(face.storageKey);
  saveBlobToDevice(file.slice(0, file.size, face.mimeType), face.fileName);
}

export function saveBlobToDevice(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  link.click();
}

export type PastedContent =
  | { kind: 'media'; file: File }
  | { kind: 'url'; url: string }
  | { kind: 'ignored' };

// Extensions too, because many systems give `.md` or fonts no type.
export const ACCEPTED_FILE_TYPES = [
  'image/*',
  'video/*',
  ...Object.entries(TEXT_FILE_ACCEPT).flat(2),
  ...Object.values(FONT_FILE_ACCEPT).flat(),
].join(',');

/** For "Add font": only extensions, because a `font/*` filter hides fonts that have no type. */
export const FONT_INPUT_ACCEPT = Object.values(FONT_FILE_ACCEPT)
  .flat()
  .join(',');

function withFallbackFileName(file: File, mimeType: string): File {
  if (file.name) return file;

  const extension = mimeType.split('/')[1]?.split('+')[0] || 'bin';
  return new File([file], `pasted.${extension}`, {
    type: mimeType,
    lastModified: file.lastModified,
  });
}

function getPastedMediaFile(data: DataTransfer): File | null {
  for (const item of Array.from(data.items)) {
    if (item.kind !== 'file') continue;

    const file = item.getAsFile();
    if (!file || file.size === 0) continue;

    const mimeType = file.type || item.type;
    if (!detectFileKind({ name: file.name, type: mimeType })) continue;

    return withFallbackFileName(file, mimeType);
  }

  return null;
}

// *** getPastedUrl ***
function getPastedUrl(data: DataTransfer): string | null {
  const text = data.getData('text/plain').trim();
  if (text.length === 0 || text.length > 2048) return null;

  try {
    const url = new URL(text);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username ||
      url.password
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export function isEditablePasteTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }

  return (
    /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable
  );
}

export function detectPastedContent(data: DataTransfer | null): PastedContent {
  if (!data) return { kind: 'ignored' };

  const file = getPastedMediaFile(data);
  if (file) return { kind: 'media', file };

  const url = getPastedUrl(data);
  if (url) return { kind: 'url', url };

  return { kind: 'ignored' };
}

export async function compressMedia(file: File): Promise<File> {
  try {
    const compressed = file.type.startsWith('image/')
      ? await compressImage(file)
      : await compressVideo(file);

    return compressed.size < file.size ? compressed : file;
  } catch (error) {
    console.error(`Failed to compress "${file.name}"`, error);
    return file;
  }
}

// *** compressImage ***
async function compressImage(file: File): Promise<File> {
  if (UNTOUCHED_IMAGE_TYPES.has(file.type)) return file;
  if (typeof OffscreenCanvas === 'undefined') return file;

  const bitmap = await createImageBitmap(file);

  try {
    const { width, height } = fitWithin(
      bitmap.width,
      bitmap.height,
      MAX_IMAGE_SIDE,
    );
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');

    if (!context) return file;

    context.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvas.convertToBlob({
      type: IMAGE_OUTPUT_TYPE,
      quality: IMAGE_OUTPUT_QUALITY,
    });

    // Browsers that cannot encode WebP quietly return a PNG instead.
    if (blob.type !== IMAGE_OUTPUT_TYPE) return file;

    return toFile(blob, file, '.webp');
  } finally {
    bitmap.close();
  }
}

// *** compressVideo ***
async function compressVideo(file: File): Promise<File> {
  // Loaded on first use: it is most of the app's JavaScript, and only saving a video needs it.
  const {
    ALL_FORMATS,
    BlobSource,
    BufferTarget,
    canEncode,
    Conversion,
    Input,
    Mp4OutputFormat,
    Output,
    QUALITY_MEDIUM,
  } = await import('mediabunny');
  if (!(await canEncode('avc'))) return file;

  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  try {
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat(), target });
    const conversion = await Conversion.init({
      input,
      output,
      video: async (track) => {
        const { width } = fitWithin(
          await track.getDisplayWidth(),
          await track.getDisplayHeight(),
          MAX_VIDEO_SIDE,
        );

        // Set only `width` to keep the aspect ratio, and never make a small video bigger.
        return {
          codec: 'avc',
          bitrate: QUALITY_MEDIUM,
          ...(width < (await track.getDisplayWidth()) && { width }),
        };
      },
    });

    const droppedVideo = conversion.discardedTracks.some(({ track }) =>
      track.isVideoTrack(),
    );

    if (!conversion.isValid || droppedVideo) return file;

    await conversion.execute();

    if (!target.buffer) return file;

    return toFile(
      new Blob([target.buffer], { type: VIDEO_OUTPUT_TYPE }),
      file,
      '.mp4',
    );
  } finally {
    input.dispose();
  }
}

// *** fitWithin ***
function fitWithin(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));

  if (scale === 1) return { width, height };

  return {
    width: toEven(width * scale),
    height: toEven(height * scale),
  };
}

// *** toEven ***
function toEven(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

// *** toFile ***
function toFile(blob: Blob, original: File, extension: string): File {
  const name = original.name.replace(/\.[^.]+$/, '') || original.name;

  return new File([blob], `${name}${extension}`, {
    type: blob.type,
    lastModified: original.lastModified,
  });
}

export { fitWithin };
