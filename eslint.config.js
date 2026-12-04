import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * The layer boundary below is the architecture, expressed as a lint rule.
 * src/core must stay a pure, environment-free description of the document:
 * no React, no DOM globals, no browser APIs. If core can't reach the DOM,
 * the DOM can never quietly become the source of truth.
 */
const coreBoundary = {
  files: ['src/core/**/*.ts'],
  languageOptions: {
    globals: {},
  },
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['react', 'react-dom', 'react/*', 'react-dom/*'],
            message: 'core is framework-agnostic.',
          },
          {
            group: ['@dom/*', '@react/*', '@ui/*', '../dom/*', '../react/*', '../ui/*'],
            message: 'core must not depend on outer layers.',
          },
        ],
      },
    ],
    'no-restricted-globals': [
      'error',
      { name: 'document', message: 'core must not touch the DOM.' },
      { name: 'window', message: 'core must not touch the DOM.' },
      { name: 'navigator', message: 'core must not touch the DOM.' },
      { name: 'localStorage', message: 'core must not touch browser storage.' },
    ],
  },
};

const domBoundary = {
  files: ['src/dom/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['react', 'react-dom', '@react/*', '@ui/*'],
            message: 'the dom layer is framework-agnostic.',
          },
        ],
      },
    ],
  },
};

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unnecessary-condition': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      eqeqeq: ['error', 'always'],
    },
  },
  coreBoundary,
  domBoundary,
  {
    files: ['**/*.test.ts', '**/*.test.tsx', 'src/**/__tests__/**'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
