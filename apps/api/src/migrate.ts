import { loadConfigOrExit } from './config/config.js';
import { runMigrations } from './db/migrate.js';
import { createStandaloneLogger } from './logging/logger.js';

// Migration entrypoint: `node dist/migrate.js`, run before the new version starts (part 7).
// Exit code 0 when the database is up to date afterwards, 1 when a migration failed.
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'migrate');
const started = performance.now();
try {
  const { applied } = await runMigrations(config.DATABASE_URL);
  logger.info({ applied, ms: Math.round(performance.now() - started) }, 'migrations applied');
} catch (error) {
  logger.error({ err: error }, 'migrations failed');
  process.exitCode = 1;
}
