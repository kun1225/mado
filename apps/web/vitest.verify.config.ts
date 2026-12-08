import { defineConfig } from 'vitest/config';

// Runs the checks kept under .claude/skills with the web app's own resolver and setup.
export default defineConfig({
  test: {
    environment: 'node',
    dir: '../..',
    include: ['.claude/skills/**/*.verify.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
