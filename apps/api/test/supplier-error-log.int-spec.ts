import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, gte } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierErrors } from '../src/db/schema.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import type { TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-ERRORLOG-LEAKCHECK';

/**
 * The web process with Kompas on the fake SAMO server: its failed requests land in
 * `supplier_errors`. The table is read on a pool of the test's own, which outlives the application.
 */
describe('the supplier error log in the application', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let kompas: TravelSupplier;
  let closed = false;
  const started = new Date();

  const rowsOf = (action: string) =>
    db
      .select()
      .from(supplierErrors)
      .where(
        and(
          eq(supplierErrors.supplierId, kompasId),
          eq(supplierErrors.action, action),
          gte(supplierErrors.occurredAt, started),
        ),
      );

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const service = app.get(SuppliersService);
    const state = (await service.findByCode('kompas'))!;
    kompasId = state.id;
    kompas = service.adapterFor(state)!;
  });

  afterAll(async () => {
    if (!closed) await app.close();
    // This file's rows only: the other files' failures of Kompas are not this file's to remove.
    await db
      .delete(supplierErrors)
      .where(and(eq(supplierErrors.supplierId, kompasId), gte(supplierErrors.occurredAt, started)));
    await pool.end();
    await fake.close();
  });

  it('records a failed request a moment later, without the token', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 403,
      json: { error: `apiKey provided, but invalid: ${TOKEN}` },
    });

    const error: unknown = await kompas.listDepartures().then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toMatchObject({ code: 'auth' });
    await vi.waitFor(
      async () => {
        expect(await rowsOf('SearchTour_TOWNFROMS')).toHaveLength(1);
      },
      { timeout: 5_000, interval: 100 },
    );
    const [row] = await rowsOf('SearchTour_TOWNFROMS');
    expect(row).toMatchObject({ code: 'auth', httpStatus: 403, samoCode: null });
    expect(row!.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(row)).not.toContain('LEAKCHECK');
    fake.reset();
  });

  it('records an answer the adapter cannot read, though the request itself succeeded', async () => {
    // Rows without an id: more unreadable rows than allowed fail the call with `unknown`.
    fake.reply('SearchTour_TOWNS', {
      json: { SearchTour_TOWNS: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] },
    });

    const error: unknown = await kompas.listResorts('2', '6').then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_TOWNS' });
    await vi.waitFor(
      async () => {
        expect(await rowsOf('SearchTour_TOWNS')).toHaveLength(1);
      },
      { timeout: 5_000, interval: 100 },
    );
    const [row] = await rowsOf('SearchTour_TOWNS');
    expect(row).toMatchObject({ code: 'unknown', samoCode: null, httpStatus: null });
    expect(row!.detail).toMatch(/\(3 of 3 rows unreadable\)$/);
    fake.reset();
  });

  it('writes the failures still waiting when the application stops', async () => {
    fake.reply('SearchTour_STATES', { status: 500, raw: 'down', contentType: 'text/plain' });

    await kompas.listCountries('2').catch(() => undefined);
    // At once: the batch would otherwise wait up to a second for others.
    await app.close();
    closed = true;

    const rows = await rowsOf('SearchTour_STATES');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ code: 'unavailable', httpStatus: 500 });
  });
});
