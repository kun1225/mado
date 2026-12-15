import { expect, test } from '@playwright/test';

import { addFiles, expectImageLoaded, FIXTURES, openLibrary } from './library';

test('Review shows one source at a time until each is kept or deleted', async ({
  page,
}) => {
  const { redSquare, blueTall } = FIXTURES;
  await openLibrary(page);
  await addFiles(page, [redSquare.file, blueTall.file]);
  for (const { name } of [redSquare, blueTall]) {
    await expect(
      page.getByRole('button', { name: `Open ${name}` }),
    ).toBeVisible();
  }

  await page.getByRole('tab', { name: 'Review' }).click();
  await expect(page).toHaveURL(/\/library\/review$/);
  await expect(page.getByText('2 left')).toBeVisible();
  const kept = await page.getByRole('img').first().getAttribute('alt');
  const deleted = kept === redSquare.name ? blueTall.name : redSquare.name;
  await expectImageLoaded(page, kept ?? '');

  await page.getByRole('button', { name: 'Keep' }).click();
  await expect(page.getByText('1 left')).toBeVisible();
  await expectImageLoaded(page, deleted);
  await page.keyboard.press('Backspace');
  await expect(page.getByText('All reviewed')).toBeVisible();

  await page.getByRole('tab', { name: 'All' }).click();
  await expect(
    page.getByRole('button', { name: `Open ${kept}` }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Open ${deleted}` }),
  ).toHaveCount(0);
});
