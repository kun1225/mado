import { config } from '@repo/eslint-config/base';
import { conventionsPlugin } from '@repo/eslint-config/conventions';

export default [
  ...config,
  {
    files: ['src/**/*.ts'],
    plugins: { conventions: conventionsPlugin },
    rules: { 'conventions/file-name': 'error' },
  },
];
