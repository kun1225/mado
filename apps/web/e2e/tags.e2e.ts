import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { addFiles, FIXTURES, openLibrary, waitForHydration } from './library';

test('a tag added in the detail dialog filters the library', async ({
  page,
}) => {
  const tagged = FIXTURES.redSquare.name;
  const untagged = FIXTURES.blueTall.name;
  await openLibrary(page);
  await addFiles(page, [FIXTURES.redSquare.file, FIXTURES.blueTall.file]);

  await page.getByRole('button', { name: `Open ${tagged}` }).click();
  const dialog = page.getByRole('dialog');
  const tagField = dialog.getByRole('combobox', { name: 'Add a tag' });
  await tagField.fill('minimal');
  await tagField.press('Enter');
  await expect(
    dialog.getByRole('button', { name: 'Remove minimal' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Filter' }).click();
  await page
    .getByRole('menuitemcheckbox', { name: 'minimal, 1 source' })
    .click();
  await page.keyboard.press('Escape');

  await expect(page).toHaveURL(/[?&]tags=minimal\b/);
  await expectOnlyCard(page, tagged, untagged);

  await page.reload();
  await waitForHydration(page);
  await expectOnlyCard(page, tagged, untagged);
});

// *** expectOnlyCard ***
async function expectOnlyCard(page: Page, shown: string, hidden: string) {
  await expect(
    page.getByRole('button', { name: `Open ${shown}` }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Open ${hidden}` }),
  ).toHaveCount(0);
}
