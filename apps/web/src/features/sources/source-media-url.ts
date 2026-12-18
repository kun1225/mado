/**
 * The URL a page shows a stored file with. A blob URL has Mado's origin, so a
 * file that can run script, opened in its own tab, could read the library. Such
 * a file (an SVG, or a record that claims another type) gets a data URL, which
 * runs with no origin.
 */
export async function createMediaUrl(blob: Blob): Promise<string> {
  if (isInertMediaType(blob.type)) return URL.createObjectURL(blob);

  return readAsDataUrl(blob);
}

// *** isInertMediaType ***
// Browsers never run script from these, even when one is opened as a page.
function isInertMediaType(type: string): boolean {
  const [mimeType = ''] = type.toLowerCase().split(';');
  if (mimeType.endsWith('+xml')) return false;

  return /^(image|video|audio)\//.test(mimeType);
}

// *** readAsDataUrl ***
function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}
