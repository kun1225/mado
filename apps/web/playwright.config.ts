import { defineConfig, devices } from '@playwright/test';

// 3100 is `pnpm dev`, which the owner may be using. 3199 is the verify-mado-web skill.
const PORT = 3299;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // The warm-up project pays for Vite's first compile, so this is each flow's own time, with room for a busy machine.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // A flaky test must fail, so it gets fixed instead of hidden.
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'warm-up', testMatch: 'warm-up.setup.ts' },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['warm-up'],
    },
  ],
  webServer: {
    // --strictPort: Vite would otherwise move to the next free port and the tests would miss it.
    command: `node node_modules/vite/bin/vite.js dev --port ${PORT} --strictPort`,
    url: `${BASE_URL}/library`,
    // Driving a server this run did not start could write into someone else's library.
    reuseExistingServer: false,
    timeout: 120_000,
    // Values already in the environment beat apps/web/.env, so a local .env cannot turn sign-in or sync on.
    env: {
      VITE_DEV_AUTH_BYPASS: 'true',
      VITE_FLAG_AUTH_GOOGLE: 'false',
      VITE_FLAG_AUTH_EMAIL_PASSWORD: 'false',
      VITE_FLAG_SYNC: 'false',
    },
  },
});
