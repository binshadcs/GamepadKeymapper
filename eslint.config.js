import js from '@eslint/js';
import globals from 'globals';

// Shared globals defined by src/shared/*.js and src/popup/labels.js
// (plain <script> / content-script files, no bundler).
const shared = {
  GPK_MSG: 'readonly',
  GPK_STORAGE: 'readonly',
  GPK_STATUS_REQUEST: 'readonly',
  GPK_BUTTONS: 'readonly',
  GPK_MODES: 'readonly',
  GPK_STICK_MODES: 'readonly',
  GPK_DEFAULTS: 'readonly',
  gpkMerge: 'readonly',
  gpkHostOf: 'readonly',
  gpkLabel: 'readonly',
};

const style = {
  'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
  'prefer-const': 'error',
  'no-var': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  curly: ['error', 'multi-line'],
  semi: ['error', 'always'],
  quotes: ['error', 'single', { avoidEscape: true }],
  'comma-dangle': ['error', 'always-multiline'],
  indent: ['error', 2, { SwitchCase: 1 }],
  'no-trailing-spaces': 'error',
  'eol-last': 'error',
};

export default [
  { ignores: ['node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    // Extension scripts: classic scripts sharing globals.
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.webextensions, ...shared },
    },
    rules: style,
  },
  {
    // Files that define the shared globals.
    files: ['src/shared/*.js', 'src/popup/labels.js'],
    rules: { 'no-unused-vars': 'off', 'no-redeclare': 'off' },
  },
  {
    // Page-world script: no extension APIs, no shared globals.
    files: ['src/page/**/*.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Node tooling. Test files also contain callbacks that run in the
    // browser (page.evaluate), so browser + extension globals are allowed.
    files: ['eslint.config.js', 'test/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser, ...globals.webextensions, ...shared },
    },
    rules: style,
  },
];
