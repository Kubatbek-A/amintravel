import { loadConfigOrExit } from './config/config.js';
import { createHttpApp } from './http/create-http-app.js';

// Web role entrypoint: the HTTP API.
const config = loadConfigOrExit();
const app = await createHttpApp(config);
// useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT and the logger can flush.
app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
await app.listen({ host: config.HOST, port: config.PORT });
