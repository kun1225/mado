import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Source } from './source.type';
import { findCopyableSource, writeSourceImage } from './source-clipboard';
import { readMediaFile } from './source-media';
import { readVideoFrame } from './source-video-frame';

vi.mock('./source-media', () => ({ readMediaFile: vi.fn() }));
vi.mock('./source-video-frame', () => ({ readVideoFrame: vi.fn() }));

function source(fields: Partial<Source>): Source {
  return { mimeType: 'image/jpeg', storageKey: 'key', ...fields } as Source;
}

const VIDEO = source({ kind: 'video', mimeType: 'video/mp4' });

// Node has no canvas, so this one only remembers what was drawn. The e2e test checks real pixels.
const drawn: unknown[] = [];
class FakeCanvas {
  getContext() {
    return { drawImage: (picture: unknown) => drawn.push(picture) };
  }
  convertToBlob({ type }: { type: string }) {
    return Promise.resolve(new Blob(['png'], { type }));
  }
}

class FakeClipboardItem {
  readonly png: Promise<Blob>;
  constructor(data: Record<string, Promise<Blob>>) {
    this.png = data['image/png'];
  }
}

const write = vi.fn<(items: FakeClipboardItem[]) => Promise<void>>();

beforeEach(() => {
  drawn.length = 0;
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  vi.stubGlobal('navigator', { clipboard: { write } });
  write.mockImplementation(async ([item]) => {
    await item.png;
  });
  vi.mocked(readMediaFile).mockResolvedValue(new File(['file'], 'key'));
  vi.mocked(readVideoFrame).mockResolvedValue({
    width: 4,
    height: 2,
  } as OffscreenCanvas);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('sources.spec.md: Copying an image', () => {
  it('hands the clipboard a promise before anything is awaited, as Safari needs', async () => {
    const copying = writeSourceImage(VIDEO, null);

    expect(write).toHaveBeenCalledOnce();
    await copying;
    expect((await write.mock.calls[0][0][0].png).type).toBe('image/png');
  });

  it('copies the video frame on screen, at the moment of the press', async () => {
    const video = { readyState: 4, videoWidth: 4, videoHeight: 2 };
    const copying = writeSourceImage(VIDEO, video as HTMLVideoElement);

    expect(drawn).toEqual([video]);
    await copying;
    expect(readMediaFile).not.toHaveBeenCalled();
  });

  it.each([
    ['no video on screen', null],
    ['a video that has not loaded', { readyState: 1 } as HTMLVideoElement],
  ])('reads a frame from the file with %s', async (_case, video) => {
    await writeSourceImage(VIDEO, video);

    expect(readVideoFrame).toHaveBeenCalledOnce();
    expect(drawn).toHaveLength(1);
  });

  it('says the browser blocked the clipboard', async () => {
    write.mockRejectedValue(new DOMException('No', 'NotAllowedError'));

    await expect(writeSourceImage(VIDEO, null)).rejects.toThrow(
      'Your browser blocked the clipboard.',
    );
  });

  it('says so when the browser has no clipboard at all', async () => {
    vi.stubGlobal('navigator', {});

    await expect(writeSourceImage(VIDEO, null)).rejects.toThrow(
      'Your browser blocked the clipboard.',
    );
  });

  it('does not blame the clipboard when the file cannot be read', async () => {
    vi.mocked(readMediaFile).mockRejectedValue(new Error('Gone'));

    await expect(writeSourceImage(VIDEO, null)).rejects.toThrow(
      'Could not read this image',
    );
  });
});

describe('findCopyableSource', () => {
  const image = source({ kind: 'image' });

  it('takes one source with a stored picture', () => {
    expect(findCopyableSource([image])).toBe(image);
  });

  it('takes nothing for no source, several, or one with no picture', () => {
    expect(findCopyableSource([])).toBeNull();
    expect(findCopyableSource([image, VIDEO])).toBeNull();
    expect(
      findCopyableSource([source({ kind: 'font', storageKey: null })]),
    ).toBeNull();
  });
});
