import { type SettingKey, type SettingValue, settingDefinition } from '@amin/contracts';
import { type DynamicModule, Global, type ModuleMetadata, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DestinationStream } from 'pino';
import pg from 'pg';
import { inject } from 'vitest';
import { type AppConfig, loadConfig } from '../../src/config/config.js';
import { ConfigModule } from '../../src/config/config.module.js';
import { DatabaseModule } from '../../src/db/database.module.js';
import { loggerModule } from '../../src/logging/logger.js';
import { QueueService } from '../../src/queue/queue.module.js';
import { HOTEL_LINK_QUEUE, HOTEL_PAGE_QUEUE, HOTEL_SYNC_QUEUE } from '../../src/queue/queues.js';
import { SettingsModule } from '../../src/settings/settings.module.js';
import { SettingsService } from '../../src/settings/settings.service.js';

/** Values of settings a test chooses; any other setting has its default. */
export type TestSettings = { [K in SettingKey]?: SettingValue<K> };

/** Settings read from `values`, then the defaults: nothing is read from or written to the database. */
export function settingsStub(values: TestSettings): Pick<SettingsService, 'get' | 'current'> {
  const read = <K extends SettingKey>(key: K) =>
    Promise.resolve(
      (Object.hasOwn(values, key)
        ? values[key]
        : settingDefinition(key).default) as SettingValue<K>,
    );
  return { get: read, current: read };
}

export interface WorkerTestModuleOptions {
  /** The modules under test, next to the configuration, the logger, the database and the settings. */
  imports: NonNullable<ModuleMetadata['imports']>;
  /** More environment variables, read like the real ones (supplier addresses and tokens). */
  env?: Record<string, string>;
  /** Settings the module reads instead of the stored ones (`settingsStub`). */
  settings?: TestSettings;
  logDestination?: DestinationStream;
  logLevel?: AppConfig['LOG_LEVEL'];
  /**
   * What stands for the queue (stage 6, part 5c: the pages and the links of hotels put jobs in
   * it): by default a stub that keeps nothing — these tests run no pg-boss.
   */
  queue?: Pick<QueueService, 'enqueue'>;
}

/** The queue of a test module: global, as QueueModule is in the application. */
@Global()
@Module({})
class QueueStubModule {
  static with(queue: Pick<QueueService, 'enqueue'>): DynamicModule {
    return {
      module: QueueStubModule,
      providers: [{ provide: QueueService, useValue: queue }],
      exports: [QueueService],
    };
  }
}

/**
 * The services of the worker role a test needs, without its jobs: the configuration, the logger,
 * the database of this run, the settings (a stub with the test's values) and `imports`. Initialized;
 * close it with `close()`. The logger is built once per process, like createTestApp's.
 */
export async function createWorkerTestModule(
  options: WorkerTestModuleOptions,
): Promise<TestingModule> {
  const config = loadConfig({
    ...options.env,
    NODE_ENV: 'test',
    LOG_LEVEL: options.logLevel ?? 'silent',
    DATABASE_URL: inject('databaseUrl'),
  });
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(config),
      loggerModule(config, options.logDestination),
      DatabaseModule.forRoot('amin-test'),
      SettingsModule,
      QueueStubModule.with(options.queue ?? { enqueue: () => Promise.resolve(null) }),
      ...options.imports,
    ],
  })
    .overrideProvider(SettingsService)
    .useValue(settingsStub(options.settings ?? {}))
    .compile();
  await moduleRef.init();
  return moduleRef;
}

/**
 * Deletes the waiting jobs of the hotels (stage 6, part 5c) that earlier files left: the card of a
 * tour and the tools of the AI ask for them, and the worker of a test with a scripted model would
 * take a `hotel.link` job and spend the model's scripted answer on it. Called before such a worker
 * starts.
 */
export async function clearHotelJobs(): Promise<void> {
  const client = new pg.Client({ connectionString: inject('databaseUrl') });
  await client.connect();
  try {
    await client.query(
      "DELETE FROM pgboss.job WHERE name = ANY($1) AND state IN ('created', 'retry')",
      [[HOTEL_PAGE_QUEUE, HOTEL_LINK_QUEUE, HOTEL_SYNC_QUEUE]],
    );
  } finally {
    await client.end();
  }
}
