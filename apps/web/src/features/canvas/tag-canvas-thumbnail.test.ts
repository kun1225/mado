import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readMediaFile } from '#/features/sources/source-media';

import {
  isAnimated,
  loadTagCanvasImage,
  toCenterSquare,
  toResize,
} from './tag-canvas-thumbnail';

vi.mock('#/features/sources/source-media', () => ({ readMediaFile: vi.fn() }));

const readFile = vi.mocked(readMediaFile);
const decode = vi.fn();
const THUMBNAIL = new Blob(['small'], { type: 'image/webp' });

beforeEach(() => {
  readFile.mockImplementation((key) =>
    Promise.resolve(new File([`original ${key}`], key)),
  );
  decode.mockImplementation(() =>
    Promise.resolve({ width: 600, height: 400, close: () => undefined }),
  );
  vi.stubGlobal('createImageBitmap', decode);
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({ drawImage: () => undefined });
      convertToBlob = () => Promise.resolve(THUMBNAIL);
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  readFile.mockReset();
  decode.mockReset();
});

describe('loadTagCanvasImage', () => {
  it('gives a small copy of a big image', async () => {
    expect(await loadTagCanvasImage(bigImage('big'))).toBe(THUMBNAIL);
  });

  it('draws one copy for every card of a source', async () => {
    const image = bigImage('shared');
    await Promise.all([loadTagCanvasImage(image), loadTagCanvasImage(image)]);

    expect(decode).toHaveBeenCalledTimes(1);
  });

  it('draws again when the file changes under the same key', async () => {
    await loadTagCanvasImage(bigImage('synced'));
    await loadTagCanvasImage({ ...bigImage('synced'), sizeBytes: 2 });

    expect(decode).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a video', { mimeType: 'video/mp4' }],
    ['a GIF', { mimeType: 'image/gif' }],
    ['an SVG', { mimeType: 'image/svg+xml' }],
    ['an image that is already small', { width: 300, height: 2000 }],
  ])('gives the original file for %s', async (name, change) => {
    const image = await loadTagCanvasImage({ ...bigImage(name), ...change });

    expect(await image.text()).toBe(`original ${name}`);
    expect(decode).not.toHaveBeenCalled();
  });

  it('gives the original file when drawing fails, and tries again later', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    decode.mockRejectedValueOnce(new Error('broken'));

    const first = await loadTagCanvasImage(bigImage('flaky'));
    expect(await first.text()).toBe('original flaky');
    expect(first.type).toBe('image/jpeg');
    expect(await loadTagCanvasImage(bigImage('flaky'))).toBe(THUMBNAIL);
  });

  it('draws more images than fit at once', async () => {
    const images = Array.from({ length: 50 }, (_, i) => bigImage(`many-${i}`));
    const loaded = await Promise.all(images.map(loadTagCanvasImage));

    expect(loaded).toEqual(images.map(() => THUMBNAIL));
  });
});

describe('isAnimated', () => {
  it.each([
    ['WebP', 'RIFF....WEBPVP8X..........ANIM'],
    ['PNG', '\x89PNG....IHDR.........acTL'],
    ['AVIF', '....ftypavis'],
  ])('spots a moving %s', async (_name, header) => {
    expect(await isAnimated(new Blob([header]))).toBe(true);
  });

  it('is false for a still image', async () => {
    expect(await isAnimated(new Blob(['RIFF....WEBPVP8 ....']))).toBe(false);
  });
});

describe('toResize', () => {
  it('sets only the short side, so the image keeps its shape', () => {
    expect(toResize(1000, 2000)).toMatchObject({ resizeWidth: 384 });
    expect(toResize(2000, 1000)).toMatchObject({ resizeHeight: 384 });
    expect(toResize(2000, 1000)).not.toHaveProperty('resizeWidth');
  });

  it('keeps the full size when the shape is unknown', () => {
    expect(toResize(null, null)).toEqual({});
  });
});

describe('toCenterSquare', () => {
  it('cuts the same amount from both ends', () => {
    expect(toCenterSquare(600, 400)).toEqual({ x: 100, y: 0, side: 400 });
    expect(toCenterSquare(400, 600)).toEqual({ x: 0, y: 100, side: 400 });
  });
});

// *** bigImage ***
function bigImage(storageKey: string) {
  return {
    storageKey,
    mimeType: 'image/jpeg',
    sizeBytes: 1,
    width: 3000,
    height: 2000,
  };
}
