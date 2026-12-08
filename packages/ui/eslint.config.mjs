import { config } from '@repo/eslint-config/react-internal';
import { withTypeScriptChecks } from '@repo/eslint-config/typescript-checks';

/** @type {import("eslint").Linter.Config} */
export default withTypeScriptChecks(config, {
  files: ['src/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: '^(#/|(\\.\\./)+apps/|(web|api|desktop)(/|$))',
            message:
              'packages/ui holds primitives only, so it never imports app code.',
          },
        ],
      },
    ],
  },
});
