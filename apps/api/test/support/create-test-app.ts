import type { Provider, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { inject } from 'vitest';
import type { DestinationStream } from 'pino';
import { type AppConfig, loadConfig } from '../../src/config/config.js';
import { configureHttpApp, createFastifyAdapter } from '../../src/http/create-http-app.js';
import { WebModule } from '../../src/web.module.js';

export interface TestAppOptions {
  /** Extra controllers that exist only for the test (routes get the `/api` prefix). */
  controllers?: Type<unknown>[];
  /** Extra providers that exist only for the test. */
  providers?: Provider[];
  /** Tests are silent unless they ask for a level. */
  logLevel?: AppConfig['LOG_LEVEL'];
  /** Where log lines go when a test wants to read them (see createLogCapture). */
  logDestination?: DestinationStream;
  /** Grace period of the HTTP shutdown; tests of the shutdown use a short one. */
  shutdownGraceMs?: number;
  /** Replaces the database of this run, e.g. by one that does not exist, to test an outage. */
  databaseUrl?: string;
  /** A built admin panel to serve; tests never pick up apps/admin/dist on their own. */
  adminDistDir?: string;
  /** More environment variables, read like the real ones (supplier addresses and tokens). */
  env?: Record<string, string>;
  /** Providers of the application replaced by a test's values (a client of an outside API). */
  overrides?: { provide: unknown; useValue: unknown }[];
}

/**
 * Boots the real web application (same adapter and setup as production) without
 * opening a port. Send requests with `app.inject()`, and call `app.close()` when done.
 *
 * The logging library builds its logger once per process, so every application created in
 * the same test file writes with the level and destination of the FIRST one. A test file
 * that reads the log must create exactly one application.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestFastifyApplication> {
  const config = loadConfig({
    ...options.env,
    NODE_ENV: 'test',
    LOG_LEVEL: options.logLevel ?? 'silent',
    DATABASE_URL: options.databaseUrl ?? inject('databaseUrl'),
  });
  let builder = Test.createTestingModule({
    imports: [WebModule.forRoot(config, { logDestination: options.logDestination })],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  });
  for (const { provide, useValue } of options.overrides ?? []) {
    builder = builder.overrideProvider(provide).useValue(useValue);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(), {
    bufferLogs: true,
  });
  await configureHttpApp(app, {
    shutdownGraceMs: options.shutdownGraceMs,
    adminDistDir: options.adminDistDir,
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
