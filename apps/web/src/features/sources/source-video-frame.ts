import type { CanvasSinkOptions } from 'mediabunny';

// Skip the very first frame, which is often black or a fade in.
const FRAME_SECONDS = 0.5;

/** One still frame near the start of a video file, or null when the file has no picture. */
export async function readVideoFrame(
  file: Blob,
  options?: CanvasSinkOptions,
): Promise<HTMLCanvasElement | OffscreenCanvas | null> {
  // Loaded on first use, so pages that never read a frame skip its download.
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } =
    await import('mediabunny');
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;

    const frame = await new CanvasSink(track, options).getCanvas(FRAME_SECONDS);
    return frame?.canvas ?? null;
  } finally {
    input.dispose();
  }
}
