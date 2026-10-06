import { loadConfigOrExit } from './config/config.js';
import { createWorkerApp } from './worker/create-worker-app.js';

// Worker role entrypoint: background jobs. Opens no port.
const config = loadConfigOrExit();
const app = await createWorkerApp(config);
// useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT and the logger can flush.
app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
