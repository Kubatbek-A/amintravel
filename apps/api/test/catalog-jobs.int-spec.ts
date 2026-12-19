import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { CatalogJobs } from '../src/catalog/catalog-jobs.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, suppliers } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { createBoss } from '../src/queue/pg-boss.js';
import {
  CATALOG_SYNC_ALL_QUEUE,
  CATALOG_SYNC_CRON,
  CATALOG_SYNC_HEARTBEAT_SECONDS,
  CATALOG_SYNC_QUEUE,
  catalogSyncAllQueue,
  DEAD_LETTER_QUEUE,
  DESTINATION_SYNC_QUEUE,
  destinationSyncQueue,
} from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { createLogCapture } from './support/log-capture.js';
import { serveSyntheticCatalog } from './support/samo-catalog.js';

const TOKEN = 'fake-samo-token-catalog-jobs';
const SHAPE = { departures: 1, countries: 2, resortsPerCountry: 2, hotelsPerCountry: 5, meals: 2 };

/**
 * The worker with Kompas configured (on the fake SAMO server) and Crystal Bay not. The catalog of
 * Kompas and its sync state are cleared after the file: the database is shared by every file.
 */
describe('catalog sync jobs', () => {
  const capture = createLogCapture();
  let fake: FakeSamoServer;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let db: Db;
  let jobs: CatalogJobs;
  let kompasId: string;
  let crystalBayId: string;
  let dailySchedule: { cron: string; timezone: string }[];

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      SUPPLIER_1_BASE_URL: fake.baseUrl,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
    });
    boss = app.get<PgBoss>(QUEUE);
    db = app.get<Db>(DATABASE);
    jobs = app.get(CatalogJobs);
    // The worker wrote its schedules at start. The daily one is read here and then removed: a run
    // that crosses 22:00 UTC must not get a scheduled sync in the middle of these tests.
    dailySchedule = (
      await db.execute<{ cron: string; timezone: string }>(
        sql`SELECT cron, timezone FROM pgboss.schedule WHERE name = ${CATALOG_SYNC_ALL_QUEUE}`,
      )
    ).rows;
    await boss.unschedule(CATALOG_SYNC_ALL_QUEUE);
    const rows = await db.select().from(suppliers);
    kompasId = rows.find((row) => row.code === 'kompas')!.id;
    crystalBayId = rows.find((row) => row.code === 'crystalbay')!.id;
  });

  afterEach(async () => {
    fake.reset();
    // Jobs of one test must not be taken for the next one's (exclusive policy) or by later files.
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('catalog.sync', 'catalog.sync-all', 'destination.sync', 'dead-letter')`,
    );
    // The nightly syncs back to their default (on again since stage 10, part 110).
    await db.delete(settings).where(eq(settings.key, 'suppliers.nightlySync'));
    app.get(SettingsService).invalidate();
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [kompasId, crystalBayId]));
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
    const pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    try {
      const cleanup = createDb(pool);
      for (const table of [
        'supplier_departures',
        'supplier_countries',
        'supplier_routes',
        'supplier_resorts',
        'supplier_meals',
        'supplier_hotels',
      ]) {
        await cleanup.execute(
          sql`DELETE FROM ${sql.identifier(table)} WHERE supplier_id = ${kompasId}`,
        );
      }
      await cleanup
        .update(suppliers)
        .set({
          lastSyncAt: null,
          lastSyncAttemptAt: null,
          lastSyncOutcome: null,
          lastSyncError: null,
          lastSyncCounts: null,
        })
        .where(eq(suppliers.id, kompasId));
    } finally {
      await pool.end();
    }
  });

  const job = async (id: string) => (await boss.findJobs(CATALOG_SYNC_QUEUE, { id }))[0];
  const waitForState = (id: string, state: string) =>
    vi.waitFor(
      async () => {
        expect((await job(id))?.state).toBe(state);
      },
      { timeout: 10_000, interval: 100 },
    );
  const kompas = async () =>
    (await db.select().from(suppliers).where(eq(suppliers.id, kompasId)))[0]!;

  it('runs a requested sync and records it on the supplier', async () => {
    serveSyntheticCatalog(fake, SHAPE);

    const id = await jobs.requestSync(kompasId);

    expect(id).toEqual(expect.any(String));
    await waitForState(id!, 'completed');
    expect(await kompas()).toMatchObject({
      lastSyncOutcome: 'ok',
      lastSyncCounts: { departures: 1, countries: 2, routes: 2, resorts: 4, meals: 2, hotels: 10 },
    });
  });

  it('keeps one sync per supplier queued or running: a second request gets null', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_HOTELS', { delayMs: 1_000, json: { SearchTour_HOTELS: [] } });

    const first = await jobs.requestSync(kompasId);
    await waitForState(first!, 'active');
    const second = await jobs.requestSync(kompasId);
    const otherSupplier = await jobs.requestSync(crystalBayId);

    expect(second).toBeNull();
    expect(otherSupplier).toEqual(expect.any(String));
    await waitForState(first!, 'completed');
    expect(await jobs.requestSync(kompasId)).toEqual(expect.any(String));
  });

  it('fails a passing supplier failure so that pg-boss retries it', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_HOTELS', { status: 503, raw: 'Service Unavailable' });

    const id = await jobs.requestSync(kompasId);

    // Waiting for its next attempt, 5–10 minutes away (retryCount counts the attempts claimed).
    await waitForState(id!, 'retry');
    expect(await job(id!)).toMatchObject({ retryLimit: 3 });
    expect(await kompas()).toMatchObject({ lastSyncOutcome: 'unavailable' });
    // The retry still holds the supplier's one place in the queue.
    expect(await jobs.requestSync(kompasId)).toBeNull();
  });

  it('sends a lasting supplier failure to the dead-letter queue at once, recorded on the supplier', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_STATES', { samoError: 2104, message: 'bad tour group' });

    const id = await jobs.requestSync(kompasId);

    await waitForState(id!, 'failed');
    expect(await job(id!)).toMatchObject({ retryCount: 0 });
    const dead = await boss.findJobs(DEAD_LETTER_QUEUE);
    expect(dead.find((entry) => entry.sourceId === id)).toMatchObject({
      sourceName: CATALOG_SYNC_QUEUE,
      data: { supplierId: kompasId },
    });
    expect(await kompas()).toMatchObject({
      lastSyncOutcome: 'bad_request',
      lastSyncError:
        'supplier request SearchTour_STATES failed: bad_request (SAMO error 2104; HTTP 200; bad tour group)',
    });
    expect(
      capture.entries().filter((entry) => entry['msg'] === 'job failed' && entry['jobId'] === id),
    ).toEqual([expect.objectContaining({ level: 50, terminal: true })]);
    // The place in the queue is free again: an administrator can ask for a sync at once.
    expect(await jobs.requestSync(kompasId)).toEqual(expect.any(String));
  });

  it('skips a supplier whose variables are not set', async () => {
    const id = await jobs.requestSync(crystalBayId);

    await waitForState(id!, 'completed');
    expect(fake.requests).toEqual([]);
    expect(
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'catalog sync skipped: supplier not configured'),
    ).toContainEqual(expect.objectContaining({ supplier: 'crystalbay' }));
  });

  it('asks daily for a sync of every supplier that is switched on and configured', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });

    expect(await jobs.requestAll()).toEqual({
      queued: ['kompas'],
      alreadyQueued: [],
      skipped: ['crystalbay', 'voyager'],
    });
    expect(await jobs.requestAll()).toEqual({
      queued: [],
      alreadyQueued: ['kompas'],
      skipped: ['crystalbay', 'voyager'],
    });

    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'catalog.sync'`);
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompasId));
    expect(await jobs.requestAll()).toEqual({
      queued: [],
      alreadyQueued: [],
      skipped: ['kompas', 'crystalbay', 'voyager'],
    });
  });

  it('asks nothing of the suppliers at night while the nightly syncs are off (stage 10, part 108)', async () => {
    await db.insert(settings).values({ key: 'suppliers.nightlySync', value: false });
    app.get(SettingsService).invalidate();
    serveSyntheticCatalog(fake, SHAPE);
    const queue = app.get(QueueService);

    const all = await queue.enqueue(catalogSyncAllQueue, {});
    const destinations = await queue.enqueue(destinationSyncQueue, {});

    const nightly = async (name: string, id: string) => (await boss.findJobs(name, { id }))[0];
    await vi.waitFor(
      async () => {
        expect((await nightly(CATALOG_SYNC_ALL_QUEUE, all!))?.state).toBe('completed');
        expect((await nightly(DESTINATION_SYNC_QUEUE, destinations!))?.state).toBe('completed');
      },
      { timeout: 10_000, interval: 100 },
    );
    expect((await nightly(CATALOG_SYNC_ALL_QUEUE, all!))?.output).toEqual({
      skipped: 'nightly_syncs_off',
    });
    expect((await nightly(DESTINATION_SYNC_QUEUE, destinations!))?.output).toEqual({
      skipped: 'nightly_syncs_off',
    });
    expect(await boss.findJobs(CATALOG_SYNC_QUEUE)).toEqual([]);
    expect(fake.requests).toEqual([]);
    expect(capture.entries().map((entry) => entry['msg'])).toEqual(
      expect.arrayContaining([
        'catalog.sync-all skipped: nightly syncs are off',
        'destination.sync skipped: nightly syncs are off',
      ]),
    );

    // The button «Обновить каталог» of «Поставщики» syncs all the same.
    const id = await jobs.requestSync(kompasId);
    await waitForState(id!, 'completed');
    expect(fake.requests.length).toBeGreaterThan(0);
    expect((await kompas()).lastSyncOutcome).toBe('ok');
  });

  it('runs the daily job from its queue, on the schedule it writes, while the nightly syncs are on', async () => {
    await db
      .insert(settings)
      .values({ key: 'suppliers.nightlySync', value: true })
      .onConflictDoUpdate({ target: settings.key, set: { value: true } });
    app.get(SettingsService).invalidate();
    serveSyntheticCatalog(fake, SHAPE);

    await app.get(QueueService).enqueue(catalogSyncAllQueue, {});

    await vi.waitFor(
      async () => {
        const syncs = await boss.findJobs(CATALOG_SYNC_QUEUE);
        expect(syncs.map((sync) => sync.data)).toEqual([{ supplierId: kompasId }]);
      },
      { timeout: 10_000, interval: 100 },
    );
    expect(dailySchedule).toEqual([{ cron: CATALOG_SYNC_CRON, timezone: 'UTC' }]);
  });

  it('never writes the token into the log', () => {
    expect(capture.text()).not.toContain(TOKEN);
  });
});

describe('catalog sync from the web role', () => {
  let web: NestFastifyApplication;

  beforeAll(async () => {
    web = await createTestApp();
  });

  afterAll(async () => {
    await web.close();
  });

  it('can ask for a sync: the admin panel will (part 5)', async () => {
    const db = web.get<Db>(DATABASE);
    const [crystalBay] = await db.select().from(suppliers).where(eq(suppliers.code, 'crystalbay'));

    const id = await web.get(CatalogJobs).requestSync(crystalBay!.id);

    expect(id).toEqual(expect.any(String));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'catalog.sync'`);
  });

  it('retries a sync whose worker died once its heartbeat is missed, not after hours', async () => {
    const db = web.get<Db>(DATABASE);
    const [crystalBay] = await db.select().from(suppliers).where(eq(suppliers.code, 'crystalbay'));
    const id = await web.get(CatalogJobs).requestSync(crystalBay!.id);
    // A worker takes the job and is killed: no heartbeat follows. No worker runs in this test,
    // so a pg-boss of its own stands in for both the dead worker and the supervisor.
    const boss = createBoss({ pool: web.get<pg.Pool>(DATABASE_POOL), role: 'web' });
    try {
      const [taken] = await boss.fetch(CATALOG_SYNC_QUEUE);
      expect(taken).toMatchObject({ id, heartbeatSeconds: CATALOG_SYNC_HEARTBEAT_SECONDS });
      expect(await web.get(CatalogJobs).requestSync(crystalBay!.id)).toBeNull();

      // Ninety seconds without a heartbeat, and the supervisor's next pass is due.
      await db.execute(
        sql`UPDATE pgboss.job SET heartbeat_on = now() - interval '90 seconds' WHERE id = ${id}`,
      );
      await db.execute(
        sql`UPDATE pgboss.queue SET monitor_on = NULL, monitor_claim_on = NULL WHERE name = ${CATALOG_SYNC_QUEUE}`,
      );
      await boss.supervise(CATALOG_SYNC_QUEUE);

      // Failed for the missing heartbeat and back in line for a retry, not active for hours.
      const [job] = await boss.findJobs(CATALOG_SYNC_QUEUE, { id: id! });
      expect(job).toMatchObject({
        state: 'retry',
        output: { value: { message: 'job heartbeat timeout' } },
      });
    } finally {
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'catalog.sync'`);
    }
  });
});
