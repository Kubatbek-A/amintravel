import { defaultServerConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  // NestJS dependency injection needs legacy decorators and `design:paramtypes` metadata.
  // Set here explicitly, so the test transform does not depend on which tsconfig it finds.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  ssr: {
    // Tests load @amin/contracts from its TypeScript source, so no build is needed first.
    // Tests run in Vite's server environment: the condition has to be set under `ssr`.
    // Without `module`: that condition makes @opentelemetry/api (a dependency of pg-boss) resolve
    // to an ESM build with extensionless imports, which Node cannot load; `node` picks its CJS build.
    resolve: {
      conditions: ['@amin/source', ...defaultServerConditions.filter((c) => c !== 'module')],
    },
  },
  test: {
    name: 'api',
    projects: [
      {
        extends: true,
        // Next to the code, and in test/ the files that need no database: the SAMO transport and
        // adapter against the fake SAMO server on a free port (`*.spec.ts`, not `*.int-spec.ts`).
        test: { name: 'unit', include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          // Every file boots a complete application: run the files one at a time.
          fileParallelism: false,
          // These tests create databases and wait for the real server; CI machines are slower
          // than a developer's (creating a database there takes up to a second).
          testTimeout: 15_000,
          hookTimeout: 30_000,
          // Creates the database of this run (needs the development server: `pnpm db:up`).
          globalSetup: ['test/support/global-setup.ts'],
        },
      },
    ],
  },
});
