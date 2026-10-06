import { defaultServerConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  // NestJS dependency injection needs legacy decorators and `design:paramtypes` metadata.
  // Set here explicitly, so the test transform does not depend on which tsconfig it finds.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  ssr: {
    // Tests load @amin/contracts from its TypeScript source, so no build is needed first.
    // Tests run in Vite's server environment: the condition has to be set under `ssr`.
    resolve: { conditions: ['@amin/source', ...defaultServerConditions] },
  },
  test: {
    name: 'api',
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          // Every file boots a complete application: run the files one at a time.
          fileParallelism: false,
          // Creates the database of this run (needs the development server: `pnpm db:up`).
          globalSetup: ['test/support/global-setup.ts'],
        },
      },
    ],
  },
});
