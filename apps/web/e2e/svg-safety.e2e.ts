import { expect, test } from '@playwright/test';

import { addFiles, expectImageLoaded, FIXTURES, openLibrary } from './library';

// "Open image in new tab" cannot be clicked in a headless context menu, so the test opens the same URL.
test('an SVG opened in its own tab runs its script with no Mado origin', async ({
  page,
  context,
}) => {
  await openLibrary(page);
  await addFiles(page, [FIXTURES.scriptBadge.file]);
  await expectImageLoaded(page, FIXTURES.scriptBadge.name);

  const src = await page
    .getByRole('img', { name: FIXTURES.scriptBadge.name })
    .getAttribute('src');
  expect(src).toMatch(/^data:image\/svg\+xml/);

  const tab = await context.newPage();
  await tab.goto(src ?? '');
  await expect(tab.locator('svg')).toHaveAttribute('data-origin', 'null');
});
