import { babelLanguageOptions } from './base.js';
import { conventionsPlugin } from './conventions.js';

const JAVASCRIPT_FILES = ['**/*.{js,mjs,cjs}'];
// Why: the TypeScript preset cannot read JSX on its own, and turning JSX on for .ts
// files would break `<Type>value` casts there.
const TSX_LANGUAGE_OPTIONS = {
  ...babelLanguageOptions,
  parserOptions: {
    ...babelLanguageOptions.parserOptions,
    babelOptions: {
      ...babelLanguageOptions.parserOptions.babelOptions,
      parserOpts: { plugins: ['jsx'] },
    },
  },
};

/**
 * Runs only `rules` on the TypeScript `files`, and keeps every rule of `config` on JavaScript.
 */
// Why: base.js has never run on the TypeScript in api and ui. Turning it on adds
// 400+ warnings (mostly no-undef on types), so TypeScript gets only the convention
// checks until base.js learns TypeScript.
export function withTypeScriptChecks(config, { files, rules }) {
  return [
    ...config.map(onlyJavaScript),
    {
      files,
      languageOptions: babelLanguageOptions,
      plugins: { conventions: conventionsPlugin },
      rules,
    },
    { files: ['**/*.tsx'], languageOptions: TSX_LANGUAGE_OPTIONS },
  ];
}

// *** onlyJavaScript ***
function onlyJavaScript(entry) {
  const isGlobalIgnore = Object.keys(entry).every(
    (key) => key === 'ignores' || key === 'name',
  );
  return entry.files || isGlobalIgnore
    ? entry
    : { ...entry, files: JAVASCRIPT_FILES };
}
