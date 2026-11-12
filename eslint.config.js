import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'server/data/**',
      '.agents/**'
    ]
  },

  js.configs.recommended,

  {
    rules: {
      // `React` is allowed: components import it by convention although the JSX runtime does not need it.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^(_|React$)', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error'
    }
  },

  // Node: API server, scripts, LMS backend, tests and tool configs.
  {
    files: ['server/**/*.js', 'scripts/**/*.js', 'lms/server.js', 'tests/**/*.js', '*.config.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } }
  },

  // k6 load tests run in k6's own runtime, which provides these globals.
  {
    files: ['tests/load/**/*.js'],
    languageOptions: { globals: { ...globals.node, __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly' } }
  },

  // Plain browser scripts: the embeddable SDK, the LMS front end and the demo page.
  {
    files: ['sdk/**/*.js', 'lms/app.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...globals.browser } }
  },

  // React dashboard and viewer.
  {
    files: ['client/src/**/*.{js,jsx}', 'client/*.config.js'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } }
    },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  {
    files: ['client/*.config.js'],
    languageOptions: { globals: { ...globals.node } }
  },

  // Must stay last: turns off stylistic rules that Prettier owns.
  prettier
];
