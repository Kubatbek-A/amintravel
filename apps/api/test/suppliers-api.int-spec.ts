import {
  ApiErrorSchema,
  SupplierListResponseSchema,
  SuppliersErrorCode,
  SyncSupplierResponseSchema,
  UpdateSupplierResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../src/managers/manager-accounts.service.js';
import { CATALOG_SYNC_QUEUE } from '../src/queue/queues.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

const UNKNOWN_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
/** Never called: no worker runs in this file, so a queued sync stays queued. */
const BASE_URL = 'http://127.0.0.1:9';

type Method = 'GET' | 'PATCH' | 'POST';

/**
 * The web application with Kompas (1) configured, Crystal Bay (2) and Voyager (3) not, and the
 * variables of a fourth supplier no row refers to. The rows of both suppliers and the sync jobs are put back after
 * each test: the database is shared by every file of the run.
 */
describe('the «Поставщики» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let kompasId: string;
  let crystalBayId: string;

  beforeAll(async () => {
    app = await createTestApp({
      logLevel: 'info',
      logDestination: log.destination,
      env: {
        SUPPLIER_1_BASE_URL: BASE_URL,
        SUPPLIER_1_API_TOKEN: 'fake-samo-token-suppliers-api-1',
        SUPPLIER_4_BASE_URL: BASE_URL,
        SUPPLIER_4_API_TOKEN: 'fake-samo-token-suppliers-api-4',
      },
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    const rows = await db.select().from(suppliers);
    kompasId = rows.find((row) => row.code === 'kompas')!.id;
    crystalBayId = rows.find((row) => row.code === 'crystalbay')!.id;
  });

  afterEach(async () => {
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = ${CATALOG_SYNC_QUEUE}`);
    await db
      .update(suppliers)
      .set({
        enabled: true,
        commissionPercent: null,
        hotelDetails: false,
        lastSyncAt: null,
        lastSyncAttemptAt: null,
        lastSyncOutcome: null,
        lastSyncError: null,
        lastSyncCounts: null,
      })
      .where(inArray(suppliers.id, [kompasId, crystalBayId]));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const list = async () =>
    SupplierListResponseSchema.parse((await call('GET', '/suppliers', admin.cookie)).json());
  const sync = (id: string) => call('POST', `/suppliers/${id}/sync`, admin.cookie);

  describe('access', () => {
    const routes = (): [Method, string, object?][] => [
      ['GET', '/suppliers'],
      ['PATCH', `/suppliers/${kompasId}`, { enabled: false }],
      ['POST', `/suppliers/${kompasId}/sync`],
    ];

    it('needs a session for each route', async () => {
      for (const [method, url, payload] of routes()) {
        const res = await call(method, url, undefined, payload);

        expect(res.statusCode, `${method} ${url}`).toBe(401);
      }
    });

    it('is refused to a manager without the admin role', async () => {
      const manager = await signIn(app, { role: 'manager' });
      for (const [method, url, payload] of routes()) {
        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode, `${method} ${url}`).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      }
      expect((await list()).suppliers[0]?.enabled).toBe(true);
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/suppliers/${kompasId}`,
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { enabled: false },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
    });
  });

  describe('GET /api/suppliers', () => {
    it('lists both suppliers, configured or not, never synced, and the variables nobody uses', async () => {
      const res = await call('GET', '/suppliers', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const body = SupplierListResponseSchema.parse(res.json());
      const never = {
        lastSuccessAt: null,
        lastAttemptAt: null,
        outcome: null,
        error: null,
        summary: null,
        job: null,
      };
      expect(body).toEqual({
        suppliers: [
          {
            id: kompasId,
            code: 'kompas',
            name: 'Kompas',
            envIndex: 1,
            configured: true,
            enabled: true,
            commissionPercent: null,
            hotelDetails: false,
            catalog: never,
          },
          {
            id: crystalBayId,
            code: 'crystalbay',
            name: 'Crystal Bay',
            envIndex: 2,
            configured: false,
            enabled: true,
            commissionPercent: null,
            hotelDetails: false,
            catalog: never,
          },
          {
            id: expect.any(String) as string,
            code: 'voyager',
            name: 'Voyager',
            envIndex: 3,
            configured: false,
            enabled: true,
            commissionPercent: null,
            hotelDetails: false,
            catalog: never,
          },
        ],
        unusedEnvIndexes: [4],
      });
      expect(res.body).not.toContain('fake-samo-token');
      expect(res.body).not.toContain(BASE_URL);
    });

    it('shows the last sync as recorded on the supplier', async () => {
      const summary = {
        departures: 1,
        countries: 2,
        routes: 2,
        resorts: 4,
        meals: 2,
        hotels: 10,
        skipped: { resorts: 0, meals: 1, hotels: 2 },
        held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 1, hotels: 3 },
      };
      await db
        .update(suppliers)
        .set({
          lastSyncAt: new Date('2026-10-07T22:01:00Z'),
          lastSyncAttemptAt: new Date('2026-10-08T04:00:00Z'),
          lastSyncOutcome: 'auth',
          lastSyncError: 'supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
          lastSyncCounts: summary,
        })
        .where(eq(suppliers.id, kompasId));

      const kompas = (await list()).suppliers[0];

      expect(kompas?.catalog).toEqual({
        lastSuccessAt: '2026-10-07T22:01:00.000Z',
        lastAttemptAt: '2026-10-08T04:00:00.000Z',
        outcome: 'auth',
        error: 'supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
        summary,
        job: null,
      });
    });
  });

  describe('PATCH /api/suppliers/:id', () => {
    it('switches a supplier off and sets its commission, and logs who did it', async () => {
      const res = await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, {
        enabled: false,
        commissionPercent: 7.5,
      });

      expect(res.statusCode).toBe(200);
      const { supplier } = UpdateSupplierResponseSchema.parse(res.json());
      expect(supplier).toMatchObject({ id: kompasId, enabled: false, commissionPercent: 7.5 });
      expect((await list()).suppliers[0]).toMatchObject({ enabled: false, commissionPercent: 7.5 });
      expect(log.entries().findLast((e) => e.msg === 'supplier updated')).toMatchObject({
        actorId: admin.manager.id,
        supplierId: kompasId,
        supplier: 'kompas',
        enabled: false,
        commissionPercent: 7.5,
      });
    });

    it('switches the descriptions of hotels on and off, and logs who did it (stage 5, part 6)', async () => {
      const on = await call('PATCH', `/suppliers/${crystalBayId}`, admin.cookie, {
        hotelDetails: true,
      });
      const listed = (await list()).suppliers.map((one) => [one.code, one.hotelDetails]);
      const off = await call('PATCH', `/suppliers/${crystalBayId}`, admin.cookie, {
        hotelDetails: false,
      });

      expect(on.statusCode).toBe(200);
      expect(UpdateSupplierResponseSchema.parse(on.json()).supplier).toMatchObject({
        id: crystalBayId,
        enabled: true,
        hotelDetails: true,
      });
      expect(listed).toEqual([
        ['kompas', false],
        ['crystalbay', true],
        ['voyager', false],
      ]);
      expect(UpdateSupplierResponseSchema.parse(off.json()).supplier.hotelDetails).toBe(false);
      expect(log.entries().findLast((e) => e.msg === 'supplier updated')).toMatchObject({
        actorId: admin.manager.id,
        supplierId: crystalBayId,
        hotelDetails: false,
      });
    });

    it('clears the commission with null and leaves what the body does not name', async () => {
      await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, {
        enabled: false,
        commissionPercent: 12.34,
      });

      const res = await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, {
        commissionPercent: null,
      });

      expect(UpdateSupplierResponseSchema.parse(res.json()).supplier).toMatchObject({
        enabled: false,
        commissionPercent: null,
      });
    });

    it.each([
      ['an empty body', {}, [[]]],
      ['a commission over 100', { commissionPercent: 100.5 }, [['commissionPercent']]],
      ['three decimals', { commissionPercent: 7.125 }, [['commissionPercent']]],
      ['enabled as text', { enabled: 'no' }, [['enabled']]],
    ])('refuses %s with the issues of the request', async (_name, body, paths) => {
      const res = await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, body);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.map((issue) => issue.path)).toEqual(paths);
      expect((await list()).suppliers[0]).toMatchObject({ enabled: true, commissionPercent: null });
    });

    it('answers 404 for an unknown supplier and 400 for an id that is not one', async () => {
      const unknown = await call('PATCH', `/suppliers/${UNKNOWN_ID}`, admin.cookie, {
        enabled: false,
      });
      const malformed = await call('PATCH', '/suppliers/kompas', admin.cookie, { enabled: false });

      expect(unknown.statusCode).toBe(404);
      expect(errorOf(unknown).code).toBe(SuppliersErrorCode.notFound);
      expect(malformed.statusCode).toBe(400);
      expect(log.entries().findLast((e) => e.msg === 'supplier change refused')).toMatchObject({
        actorId: admin.manager.id,
        supplierId: UNKNOWN_ID,
        reason: 'SupplierNotFoundError',
      });
    });

    it('refuses an administrator demoted while the request is on its way', async () => {
      const demoted = await signIn(app, { role: 'admin' });
      // Another administrator holds the access lock and is taking the role away: the request has
      // passed the role check and waits for the lock, then must see the demotion.
      const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
      let committed = false;
      try {
        await other.query('BEGIN');
        await other.query(MANAGER_ACCESS_LOCK_SQL);
        await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [
          demoted.manager.id,
        ]);

        const pending = call('PATCH', `/suppliers/${kompasId}`, demoted.cookie, {
          enabled: false,
        });
        await waitForLockWaiter(other);
        await other.query('COMMIT');
        committed = true;
        const res = await pending;

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      } finally {
        // Never return a connection to the pool inside a transaction that holds the lock.
        if (!committed) await other.query('ROLLBACK').catch(() => undefined);
        other.release();
      }
      expect((await list()).suppliers[0]?.enabled).toBe(true);
      expect(log.entries().findLast((e) => e.msg === 'supplier change refused')).toMatchObject({
        actorId: demoted.manager.id,
        supplierId: kompasId,
        reason: 'ActorNotAdminError',
      });
    });
  });

  describe('POST /api/suppliers/:id/sync', () => {
    it('puts a sync in the queue and shows it queued', async () => {
      const res = await sync(kompasId);

      expect(res.statusCode).toBe(200);
      const body = SyncSupplierResponseSchema.parse(res.json());
      expect(body.queued).toBe(true);
      expect(body.supplier.catalog.job).toEqual({
        state: 'queued',
        requestedAt: expect.any(String) as string,
        retryAt: null,
      });
      expect(log.entries().findLast((e) => e.msg === 'catalog sync requested')).toMatchObject({
        actorId: admin.manager.id,
        supplier: 'kompas',
        queued: true,
        state: 'queued',
      });
    });

    it('queues a sync of a switched-off supplier too: it keeps its catalog', async () => {
      await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompasId));

      const res = await sync(kompasId);

      expect(SyncSupplierResponseSchema.parse(res.json()).queued).toBe(true);
    });

    it('does not queue a second sync while one is queued, and says so', async () => {
      await sync(kompasId);

      const res = await sync(kompasId);

      const body = SyncSupplierResponseSchema.parse(res.json());
      expect(body.queued).toBe(false);
      expect(body.supplier.catalog.job?.state).toBe('queued');
      expect(
        (
          await db.execute(
            sql`SELECT count(*)::int AS jobs FROM pgboss.job WHERE name = ${CATALOG_SYNC_QUEUE}`,
          )
        ).rows[0],
      ).toEqual({ jobs: 1 });
    });

    it('says that the sync is running', async () => {
      await sync(kompasId);
      await db.execute(
        sql`UPDATE pgboss.job SET state = 'active', started_on = now()
          WHERE name = ${CATALOG_SYNC_QUEUE} AND singleton_key = ${kompasId}`,
      );

      const body = SyncSupplierResponseSchema.parse((await sync(kompasId)).json());

      expect(body.queued).toBe(false);
      expect(body.supplier.catalog.job).toMatchObject({ state: 'running', retryAt: null });
      expect((await list()).suppliers[0]?.catalog.job?.state).toBe('running');
    });

    it('says until when the sync waits for its next attempt', async () => {
      await sync(kompasId);
      const retryAt = new Date(Date.now() + 7 * 60_000);
      retryAt.setMilliseconds(0);
      await db.execute(
        sql`UPDATE pgboss.job SET state = 'retry', start_after = ${retryAt.toISOString()}
          WHERE name = ${CATALOG_SYNC_QUEUE} AND singleton_key = ${kompasId}`,
      );

      const body = SyncSupplierResponseSchema.parse((await sync(kompasId)).json());

      expect(body.queued).toBe(false);
      expect(body.supplier.catalog.job).toMatchObject({
        state: 'waiting_retry',
        retryAt: retryAt.toISOString(),
      });
    });

    it('queues a new sync once the last one has finished', async () => {
      await sync(kompasId);
      await db.execute(
        sql`UPDATE pgboss.job SET state = 'completed', completed_on = now()
          WHERE name = ${CATALOG_SYNC_QUEUE} AND singleton_key = ${kompasId}`,
      );

      const body = SyncSupplierResponseSchema.parse((await sync(kompasId)).json());

      expect(body.queued).toBe(true);
      expect(body.supplier.catalog.job?.state).toBe('queued');
    });

    it('refuses a supplier whose variables are not set, queueing nothing', async () => {
      const res = await sync(crystalBayId);

      expect(res.statusCode).toBe(409);
      expect(errorOf(res).code).toBe(SuppliersErrorCode.notConfigured);
      expect((await list()).suppliers[1]?.catalog.job).toBeNull();
    });

    it('answers 404 for an unknown supplier', async () => {
      const res = await sync(UNKNOWN_ID);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SuppliersErrorCode.notFound);
    });
  });
});
