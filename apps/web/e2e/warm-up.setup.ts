import { test as setup } from '@playwright/test';

import { openLibrary } from './library';

// Vite compiles the client on the first visit, which can pass a minute on a busy machine.
// Paying for it once here keeps that time out of every test's own timeout.
setup('compile the app once before the flows', async ({ page }) => {
  setup.setTimeout(180_000);
  await openLibrary(page);
});
