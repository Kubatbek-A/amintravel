// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // .worktrees and .claude can hold complete copies of this repository (git worktrees).
  globalIgnores([
    '**/dist/',
    '**/coverage/',
    '**/test-results/',
    '**/playwright-report/',
    '.worktrees/',
    '.claude/',
    '.superpowers/',
    '.playwright-mcp/',
    // Documents: CI does not run on a push that changes only these (ci.yml paths-ignore); Prettier
    // leaves them out too (.prettierignore). A script kept there is a note, not code of the project.
    'docs/',
    'reports/',
    'research_notes/',
  ]),
  {
    files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        // Type-aware linting: each file is linted with the nearest tsconfig.json that includes it.
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Both are part of recommendedTypeChecked; listed so nobody turns them off by accident.
      // An unawaited promise in a request or job handler is a silent data-loss bug.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  {
    // Rules of hooks and the React Compiler's checks, for the admin panel's components.
    files: ['apps/admin/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },
  // Must stay last: switches off stylistic rules that would fight Prettier.
  prettier,
);
