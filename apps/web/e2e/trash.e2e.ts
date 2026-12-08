import { expect, test } from '@playwright/test';

import { addFiles, FIXTURES, openLibrary } from './library';

test('a deleted source goes to the trash and can be put back', async ({
  page,
}) => {
  const { name } = FIXTURES.redSquare;
  await openLibrary(page);
  await addFiles(page, [FIXTURES.redSquare.file]);

  await page.getByRole('button', { name: `Delete ${name}` }).click();
  await expect(page.getByRole('button', { name: `Open ${name}` })).toHaveCount(
    0,
  );

  await page.getByRole('tab', { name: 'Deleted' }).click();
  await expect(page).toHaveURL(/\/library\/deleted$/);
  await page.getByRole('checkbox', { name: `Select ${name}` }).click();
  await page.getByRole('button', { name: 'Put back' }).click();
  await expect(page.getByText('Nothing has been deleted yet.')).toBeVisible();

  await page.getByRole('tab', { name: 'All' }).click();
  await expect(
    page.getByRole('button', { name: `Open ${name}` }),
  ).toBeVisible();
});
