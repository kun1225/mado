import path from 'node:path';

import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

// Each test gets a new browser context, so IndexedDB and OPFS start empty: every test starts from an empty library.

export const FIXTURES = {
  redSquare: { file: fixturePath('red-square.png'), name: 'red-square' },
  blueTall: { file: fixturePath('blue-tall.jpg'), name: 'blue-tall' },
  // Its script writes the page origin on the root, so a test can see where it ran.
  scriptBadge: { file: fixturePath('script-badge.svg'), name: 'script-badge' },
} as const;

export async function openLibrary(page: Page, url = '/library') {
  await page.goto(url);
  await waitForHydration(page);
}

// *** waitForHydration ***
// The server renders the whole page, so buttons show before React attaches any handler.
// A file set on the input before that is lost, and React then ignores the same files set again.
export async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const input = document.querySelector('input[type=file]');
    return (
      input !== null &&
      Object.keys(input).some((key) => key.startsWith('__reactProps'))
    );
  });
}

// *** addFiles ***
// The OS file picker cannot be driven, and the hidden input runs the same add path as the dock button.
export async function addFiles(page: Page, files: string[]) {
  await page.locator('input[type=file]').first().setInputFiles(files);
}

// *** expectImageLoaded ***
// A broken <img> still has a visible box, so only a decoded image proves the file was stored and read back.
export async function expectImageLoaded(page: Page, name: string) {
  const image = page.getByRole('img', { name });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);
}

// *** fixturePath ***
function fixturePath(fileName: string) {
  return path.join(import.meta.dirname, 'fixtures', fileName);
}
