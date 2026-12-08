import { expect, test } from '@playwright/test';

import { addFiles, FIXTURES, openLibrary } from './library';

test('a new collection holds a source added from the detail dialog', async ({
  page,
}) => {
  const { name } = FIXTURES.redSquare;
  await openLibrary(page);

  await page.getByRole('button', { name: 'New collection' }).click();
  await expect(page).toHaveURL(/\/collection\/[^/?]+/);
  const title = page.getByRole('textbox');
  await expect(title).toHaveValue('New collection');
  await title.fill('Moodboard');
  await title.press('Enter');
  await expect(title).toHaveValue('Moodboard');

  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await addFiles(page, [FIXTURES.redSquare.file]);
  await page.getByRole('button', { name: `Open ${name}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Moodboard' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Remove Moodboard' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('link', { name: /^Moodboard\s*1 save$/ }).click();
  await expect(page.getByRole('textbox')).toHaveValue('Moodboard');
  await expect(
    page.getByRole('button', { name: `Open ${name}` }),
  ).toBeVisible();
});
