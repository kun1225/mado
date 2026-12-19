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
    files: ['src/**/*.tsx'],
    ignores: [
      // Why: hidden file pickers, and the round add button that floats over the library. Nothing else looks like it.
      'src/components/action-dock/action-dock-add-source.tsx',
      // Why: the button is the whole canvas node, an image tile that fills it.
      'src/features/canvas/components/tag-canvas-source-card.tsx',
      // Why: the color radio is hidden (`sr-only`); its label draws the swatch.
      'src/features/collections/components/collection-color-dialog.tsx',
      // Why: the dashed "new collection" tile is the size and shape of a collection card.
      'src/features/collections/components/collection-new-card.tsx',
      // Why: the landing steps and the header nav pill are drawn for the landing page only.
      'src/features/landing/components/landing-features.tsx',
      'src/features/landing/components/landing-header.tsx',
      // Why: the settings tabs slide a shared layer under the labels, like LiquidTabs.
      'src/features/settings/components/settings-dialog.tsx',
      // Why: the card's open and select areas cover the whole card, and its round checkbox sits on the image.
      'src/features/sources/components/source-card.tsx',
      // Why: the view switch sits on the font preview, in its inverted colors.
      'src/features/sources/components/source-detail-font.tsx',
      // Why: each swatch is painted with the color it copies.
      'src/features/sources/components/source-detail-palette.tsx',
      // Why: the text editor fills the dialog with no border, like a page.
      'src/features/sources/components/source-detail-text.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "JSXOpeningElement[name.name=/^(a|button|input|select|textarea)$/] > JSXAttribute[name.name='className']",
          message:
            'Do not style a control by hand. Use a part of packages/ui, or add a variant to it. See "Reuse UI" in AGENTS.md.',
        },
      ],
    },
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
