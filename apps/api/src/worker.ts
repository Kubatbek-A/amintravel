import { loadConfigOrExit } from './config/config.js';
import { createStandaloneLogger } from './logging/logger.js';
import { createWorkerApp } from './worker/create-worker-app.js';

// Worker role entrypoint: background jobs. Opens no port.
const config = loadConfigOrExit();
try {
  const app = await createWorkerApp(config);
  // useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT and the logger can flush.
  app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
} catch (error) {
  // The worker cannot start without its queue (database down, pg-boss schema of another
  // version): one JSON line with the cause, exit code 1, and the container restarts it (part 7).
  createStandaloneLogger(config, 'worker').error({ err: error }, 'worker failed to start');
  process.exitCode = 1;
  // Connections opened during the failed start would keep the process alive until they idle out.
  setTimeout(() => process.exit(1), 1_000).unref();
}
