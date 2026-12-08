import { config } from '@repo/eslint-config/base';
import { withTypeScriptChecks } from '@repo/eslint-config/typescript-checks';

export default withTypeScriptChecks(config, {
  files: ['src/**/*.ts'],
  rules: { 'conventions/file-name': 'error' },
});
