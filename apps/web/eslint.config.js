//  @ts-check

import { fileURLToPath } from 'node:url';

import { tanstackConfig } from '@tanstack/eslint-config';
import {
  conventionsPlugin,
  readDomainMap,
} from '@repo/eslint-config/conventions';
import { importSortConfig } from '@repo/eslint-config/import-sort';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));
// Why: the arrows in ARCHITECTURE.md are the allow list, so the doc and the check cannot drift.
const domains = readDomainMap(
  fileURLToPath(new URL('./ARCHITECTURE.md', import.meta.url)),
);

export default [
  ...tanstackConfig,
  importSortConfig,
  {
    rules: {
      'import/no-cycle': 'off',
      'import/order': 'off',
      'sort-imports': 'off',
      '@typescript-eslint/array-type': 'off',
      '@typescript-eslint/require-await': 'off',
      'pnpm/json-enforce-catalog': 'off',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'off',
      'no-global-assign': 'off',
    },
  },
  { plugins: { conventions: conventionsPlugin } },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/routeTree.gen.ts'],
    rules: { 'conventions/file-name': 'error' },
  },
  {
    // Why: TanStack Router reads these names: __root, $param folders and files.
    files: ['src/routes/**/*.{ts,tsx}'],
    rules: {
      'conventions/file-name': [
        'error',
        { topic: '^(__root|\\$[a-zA-Z]+|[a-z0-9]+(-[a-z0-9]+)*)$' },
      ],
    },
  },
  {
    // Why: route files export TanStack's `Route`, not a component named after the file.
    files: [
      'src/components/**/*.tsx',
      'src/features/**/*.tsx',
      'src/routes/**/-components/**/*.tsx',
    ],
    ignores: ['**/*.test.tsx'],
    rules: { 'conventions/component-name': 'error' },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    // Why: a test may wire several domains together to prove a flow across them.
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'conventions/import-boundaries': ['error', { srcDir, domains }] },
  },
  {
    files: ['src/**/*.actions.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                '^(react|react-dom|@tanstack/react-[a-z-]+)(/|$)|\\.hooks$',
              message:
                'Actions are plain async functions with no React. Put React code in <topic>.hooks.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    ignores: ['eslint.config.js', 'prettier.config.js'],
  },
];
