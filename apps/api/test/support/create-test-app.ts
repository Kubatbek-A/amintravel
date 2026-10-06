import type { Provider, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { loadConfig } from '../../src/config/config.js';
import { configureHttpApp, createFastifyAdapter } from '../../src/http/create-http-app.js';
import { WebModule } from '../../src/web.module.js';

export interface TestAppOptions {
  /** Extra controllers that exist only for the test (routes get the `/api` prefix). */
  controllers?: Type<unknown>[];
  /** Extra providers that exist only for the test. */
  providers?: Provider[];
}

/**
 * Boots the real web application (same adapter and setup as production) without
 * opening a port. Send requests with `app.inject()`, and call `app.close()` when done.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestFastifyApplication> {
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
  const moduleRef = await Test.createTestingModule({
    imports: [WebModule.forRoot(config)],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(), {
    logger: false,
  });
  await configureHttpApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
