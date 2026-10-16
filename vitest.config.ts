import { defineConfig } from 'vitest/config';

// One `vitest run` for the whole workspace. Every package keeps its own vitest.config.ts, and so do
// the deploy scripts (deploy/vitest.config.ts).
export default defineConfig({
  test: {
    projects: ['apps/*/vitest.config.ts', 'packages/*/vitest.config.ts', 'deploy/vitest.config.ts'],
  },
});
