import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { settings } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const KEYS = ['search.offersForAi', 'search.cacheMinutes'];

/** The settings as the web process reads them from the database of this run. */
describe('SettingsService in the web process', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let service: SettingsService;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'warn', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    service = app.get(SettingsService);
    // Stored before the first read of the process: the application reads settings on demand.
    await db.insert(settings).values([
      { key: 'search.offersForAi', value: 5 },
      { key: 'search.cacheMinutes', value: 'soon' },
    ]);
  });

  afterAll(async () => {
    await db.delete(settings).where(inArray(settings.key, KEYS));
    await app.close();
  });

  it('reads a stored value, and keeps what it read for the cache period', async () => {
    expect(await service.get('search.offersForAi')).toBe(5);

    await db.update(settings).set({ value: 7 }).where(eq(settings.key, 'search.offersForAi'));

    expect(await service.get('search.offersForAi')).toBe(5);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
  });

  it('gives the default for a stored value that does not pass, logging it once', async () => {
    expect(await service.get('search.cacheMinutes')).toBe(5);
    expect(await service.get('search.cacheMinutes')).toBe(5);

    const ignored = capture
      .entries()
      .filter(
        (entry) =>
          entry['msg'] ===
          'stored setting ignored: it does not pass its schema, the default is in force',
      );
    expect(ignored).toHaveLength(1);
    expect(ignored[0]).toMatchObject({
      level: 40,
      context: 'SettingsService',
      key: 'search.cacheMinutes',
      problem: 'invalid_type',
    });
  });
});
