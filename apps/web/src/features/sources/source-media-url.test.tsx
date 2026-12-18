import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMediaUrl } from './source-media-url';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';

// jsdom has no blob URLs.
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:http://localhost/media');
});

afterEach(() => vi.clearAllMocks());

// Runs in jsdom for FileReader, which Node does not have.
describe('sources.spec.md: a stored file that can run script gets a data URL', () => {
  it('shows an SVG through a data URL, so opened in a tab it has no Mado origin', async () => {
    const url = await createMediaUrl(
      new Blob([SVG], { type: 'image/svg+xml' }),
    );

    expect(url).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(atob(url.split(',')[1] ?? '')).toBe(SVG);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('uses a data URL for any other type a record claims', async () => {
    for (const type of [
      'text/html',
      'application/xhtml+xml',
      'image/svg+xml; charset=utf-8',
      '',
    ]) {
      const url = await createMediaUrl(new Blob(['<p>hi</p>'], { type }));

      expect(url).toMatch(/^data:/);
    }
  });

  it('keeps a blob URL for a plain image, video or audio file', async () => {
    for (const type of ['image/png', 'image/gif', 'video/mp4', 'audio/mpeg']) {
      expect(await createMediaUrl(new Blob(['bytes'], { type }))).toBe(
        'blob:http://localhost/media',
      );
    }
  });
});
