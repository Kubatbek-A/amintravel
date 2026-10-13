import { type SettingKey, type SettingValue, settingDefinition } from '@amin/contracts';
import type { ModuleMetadata } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DestinationStream } from 'pino';
import { inject } from 'vitest';
import { type AppConfig, loadConfig } from '../../src/config/config.js';
import { ConfigModule } from '../../src/config/config.module.js';
import { DatabaseModule } from '../../src/db/database.module.js';
import { loggerModule } from '../../src/logging/logger.js';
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
      ...options.imports,
    ],
  })
    .overrideProvider(SettingsService)
    .useValue(settingsStub(options.settings ?? {}))
    .compile();
  await moduleRef.init();
  return moduleRef;
}
