import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/db/migrate.js';
import { ensureQueuesAt } from '../../src/queue/pg-boss.js';
import { createDatabase, DEFAULT_ADMIN_URL, dropDatabase, dropStaleDatabases } from './db-admin.js';
import { dropMigrationData } from './migration-data.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** URL of the database created for this test run, with every migration applied. */
    databaseUrl: string;
    /** Maintenance database of the same server, for tests that create databases of their own. */
    adminUrl: string;
  }
}

/** Databases of runs that were killed before their teardown are dropped after this long. */
const STALE_AFTER_MS = 60 * 60 * 1000;

/**
 * Runs once per `vitest` run, before any integration test file: creates a database that only
 * this run uses, migrates it, and drops it afterwards, so runs never see each other's data.
 * Test files receive the URL through `inject('databaseUrl')`.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? DEFAULT_ADMIN_URL;
  // Checked before any use: an error about a malformed URL would carry the URL, password included.
  if (!URL.canParse(adminUrl)) throw new Error('TEST_DATABASE_ADMIN_URL is not a valid URL');
  let created: { name: string; url: string } | undefined;
  try {
    for (const prefix of ['amin_test', 'amin_migrate']) {
      await dropStaleDatabases(adminUrl, prefix, STALE_AFTER_MS);
    }
    created = await createDatabase(adminUrl, 'amin_test');
    await runMigrations(created.url);
    // The partner's excursion tours of migration 0128 (stage 10, part 98) out of the run database:
    // with them every turn of the AI of Turkey would ask the kind of the rest first. Stage 10, part
    // 110: the article «Виза в ОАЭ» and the settings of 0134 too (a search of the knowledge base, a
    // search of the UAE of a test would find them). The tests write the rows they need;
    // excursion-tours-migration.int-spec.ts and uae-rules-migration.int-spec.ts read those of the
    // migrations.
    await dropMigrationData(created.url);
    // The same step as `dist/migrate.js`: the run database gets the queues of the registry too.
    await ensureQueuesAt(created.url);
  } catch (error) {
    if (created) await dropDatabase(adminUrl, created.name);
    const server = new URL(adminUrl);
    server.password = '';
    throw new Error(
      `cannot prepare the test database at ${server.href} (is it running? pnpm db:up)`,
      {
        cause: error,
      },
    );
  }
  const { name, url } = created;
  project.provide('databaseUrl', url);
  project.provide('adminUrl', adminUrl);
  return async () => {
    await dropDatabase(adminUrl, name);
  };
}
