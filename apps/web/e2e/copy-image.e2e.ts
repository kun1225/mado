import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { addFiles, FIXTURES, openLibrary } from './library';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const COPY = 'ControlOrMeta+c';

test('Cmd/Ctrl+C on one selected card copies its image as a PNG', async ({
  page,
}) => {
  const { file, name } = FIXTURES.blueTall;
  await openLibrary(page);
  await addFiles(page, [file]);
  await page.getByRole('checkbox', { name: `Select ${name}` }).click();

  await page.keyboard.press(COPY);

  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  const image = await readClipboardImage(page);
  expect(image.types).toEqual(['image/png']);
  expect(image.size).toEqual(await readNaturalSize(page, name));
  const [red, , blue] = image.center;
  expect(blue).toBeGreaterThan(red);
});

test('"Copy image" in the detail dialog keeps transparency', async ({
  page,
}) => {
  await openLibrary(page);
  await addFrameImage(page, 'frame');
  await page.getByRole('button', { name: 'Open frame' }).click();

  await page.getByRole('button', { name: 'Copy image' }).click();

  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  const image = await readClipboardImage(page);
  expect(image.types).toEqual(['image/png']);
  expect(image.size).toEqual([60, 40]);
  expect(image.center[3]).toBe(0);
  expect(image.corner[3]).toBe(255);
});

test('Cmd/Ctrl+C stays with the browser for several cards and for text in a field', async ({
  page,
}) => {
  const { redSquare, blueTall } = FIXTURES;
  await openLibrary(page);
  await addFiles(page, [redSquare.file, blueTall.file]);
  await page.evaluate(() => navigator.clipboard.writeText('before'));
  for (const { name } of [redSquare, blueTall]) {
    await page.getByRole('checkbox', { name: `Select ${name}` }).click();
  }

  await page.keyboard.press(COPY);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'before',
  );

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: `Open ${redSquare.name}` }).click();
  await page.getByRole('textbox', { name: 'Name' }).selectText();
  await page.keyboard.press(COPY);
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(redSquare.name);
});

test('a blocked clipboard shows a toast that says so', async ({ page }) => {
  const { file, name } = FIXTURES.redSquare;
  // Headless Chromium has no prompt to refuse, so the refusal itself is faked.
  await page.addInitScript(() => {
    navigator.clipboard.write = () =>
      Promise.reject(new DOMException('Denied', 'NotAllowedError'));
  });
  await openLibrary(page);
  await addFiles(page, [file]);
  await page.getByRole('checkbox', { name: `Select ${name}` }).click();

  await page.keyboard.press(COPY);

  await expect(
    page.getByText('Your browser blocked the clipboard.'),
  ).toBeVisible();
});

// *** readClipboardImage ***
async function readClipboardImage(page: Page) {
  return page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item.getType('image/png'));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const pixel = (x: number, y: number) => [
      ...context.getImageData(x, y, 1, 1).data,
    ];
    return {
      types: [...item.types],
      size: [bitmap.width, bitmap.height],
      corner: pixel(0, 0),
      center: pixel(bitmap.width >> 1, bitmap.height >> 1),
    };
  });
}

// *** readNaturalSize ***
async function readNaturalSize(page: Page, name: string) {
  return page
    .getByRole('img', { name })
    .evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
}

// *** addFrameImage ***
// A WebP with a see-through middle, drawn here because no fixture has transparency.
async function addFrameImage(page: Page, name: string) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 60;
    canvas.height = 40;
    const context = canvas.getContext('2d')!;
    context.fillRect(0, 0, 60, 40);
    context.clearRect(15, 10, 30, 20);
    return canvas.toDataURL('image/webp').split(',')[1];
  });
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: `${name}.webp`,
      mimeType: 'image/webp',
      buffer: Buffer.from(base64, 'base64'),
    });
}
