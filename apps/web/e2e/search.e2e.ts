import { expect, test } from '@playwright/test';

import { addFiles, FIXTURES, openLibrary } from './library';

test('search finds a source by its name and opens it', async ({ page }) => {
  const found = FIXTURES.redSquare.name;
  const other = FIXTURES.blueTall.name;
  await openLibrary(page);
  await addFiles(page, [FIXTURES.redSquare.file, FIXTURES.blueTall.file]);
  // Search reads the data already loaded, so wait for the cards first.
  await expect(
    page.getByRole('button', { name: `Open ${other}` }),
  ).toBeVisible();

  await page
    .getByRole('combobox', { name: 'Search collections and saves' })
    .fill('red squa');

  const suggestions = page.getByRole('listbox', { name: 'Suggestions' });
  await expect(suggestions.getByRole('option', { name: found })).toBeVisible();
  await expect(suggestions.getByRole('option', { name: other })).toHaveCount(0);

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/[?&]source=/);
  await expect(
    page.getByRole('dialog').getByRole('textbox', { name: 'Name' }),
  ).toHaveValue(found);
});
