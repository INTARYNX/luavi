import js from '@eslint/js';
import globals from 'globals';

/* Third-party libraries loaded by classic <script> tags before the modules. */
const vendor = { L: 'readonly', turf: 'readonly', THREE: 'readonly', maptalks: 'readonly', Cesium: 'readonly' };

export default [
  { ignores: ['dist/', 'site/app/vendor/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    files: ['site/app/**/*.js', 'site/js/**/*.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.browser, ...vendor } }
  },
  { files: ['site/sw.js'], languageOptions: { sourceType: 'script', globals: globals.serviceworker } },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', '*.config.{js,mjs}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...vendor } }
  },
  {
    rules: {
      'no-var': 'error',
      'object-shorthand': 'error',
      'prefer-arrow-callback': 'error',
      'prefer-const': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { caughtErrors: 'none' }]
    }
  }
];
