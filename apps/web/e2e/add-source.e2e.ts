import { expect, test } from '@playwright/test';

import { addFiles, FIXTURES, openLibrary } from './library';

test('an added image shows as a card in the library grid', async ({ page }) => {
  await openLibrary(page);

  await addFiles(page, [FIXTURES.redSquare.file, FIXTURES.blueTall.file]);

  for (const { name } of [FIXTURES.redSquare, FIXTURES.blueTall]) {
    await expect(
      page.getByRole('button', { name: `Open ${name}` }),
    ).toBeVisible();
    await expect(page.getByRole('img', { name })).toBeVisible();
  }
});
