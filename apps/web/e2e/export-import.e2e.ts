import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

import type { Download, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { addFiles, expectImageLoaded, FIXTURES, openLibrary } from './library';

test('an exported library imports into an empty one', async ({
  browser,
}, testInfo) => {
  const exporting = await newLibraryPage();
  await addSourceInCollection(exporting, 'Moodboard');
  await addFiles(exporting, [FIXTURES.blueTall.file]);
  await expect(
    exporting.getByRole('button', { name: `Open ${FIXTURES.blueTall.name}` }),
  ).toBeVisible();

  const download = await exportLibrary(exporting);
  const folder = await unzip(download, testInfo.outputPath('export'));
  expect(existsSync(path.join(folder, 'library.json'))).toBe(true);

  const importing = await newLibraryPage();
  await importFolder(importing, folder);

  await expect(
    importing.getByRole('link', { name: /^Moodboard\s*1 save$/ }),
  ).toBeVisible();
  for (const { name } of [FIXTURES.redSquare, FIXTURES.blueTall]) {
    await expectImageLoaded(importing, name);
  }
  await expectCollectionHoldsOnly(
    importing,
    'Moodboard',
    FIXTURES.redSquare.name,
    FIXTURES.blueTall.name,
  );

  // A failed test discards its worker, so only a passing test needs this.
  await exporting.context().close();
  await importing.context().close();

  // *** newLibraryPage ***
  // A new context is a new profile, so the import lands in an empty library.
  async function newLibraryPage() {
    const context = await browser.newContext();
    // Chrome's "Save as" picker cannot be driven, so take the OPFS path that Safari and Firefox use.
    await context.addInitScript(() => {
      Reflect.deleteProperty(window, 'showSaveFilePicker');
    });
    const page = await context.newPage();
    await openLibrary(page);
    return page;
  }
});

// *** addSourceInCollection ***
async function addSourceInCollection(page: Page, name: string) {
  await page.getByRole('button', { name: 'New collection' }).click();
  const title = page.getByRole('textbox');
  await expect(title).toHaveValue('New collection');
  await title.fill(name);
  await title.press('Enter');
  await addFiles(page, [FIXTURES.redSquare.file]);
  await expect(
    page.getByRole('button', { name: `Open ${FIXTURES.redSquare.name}` }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(
    page.getByRole('link', { name: new RegExp(`^${name}\\s*1 save$`) }),
  ).toBeVisible();
}

// *** exportLibrary ***
async function exportLibrary(page: Page) {
  await openDataTab(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export .zip' }).click();
  return downloadPromise;
}

// *** openDataTab ***
async function openDataTab(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Data' }).click();
  await expect(page).toHaveURL(/[?&]settings=data\b/);
}

// *** unzip ***
// Returns the export's top folder, which holds library.json.
async function unzip(download: Download, outDir: string) {
  const zipPath = path.join(outDir, download.suggestedFilename());
  await download.saveAs(zipPath);
  execFileSync('unzip', ['-q', zipPath, '-d', outDir]);
  return path.join(outDir, path.basename(zipPath, '.zip'));
}

// *** importFolder ***
async function importFolder(page: Page, folder: string) {
  await openDataTab(page);
  await page.locator('input[webkitdirectory]').setInputFiles(folder);
  // A plain-folder import would make more collections, so this proves library.json was read.
  await expect(
    page.getByText('Imported 2 sources and 1 collection.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close settings' }).click();
}

// *** expectCollectionHoldsOnly ***
// The count on the card can be right while the wrong source sits inside.
async function expectCollectionHoldsOnly(
  page: Page,
  collection: string,
  inside: string,
  outside: string,
) {
  await page
    .getByRole('link', { name: new RegExp(`^${collection}\\s`) })
    .click();
  await expect(
    page.getByRole('button', { name: `Open ${inside}` }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Open ${outside}` }),
  ).toHaveCount(0);
}
