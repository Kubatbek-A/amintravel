import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CatalogStore } from '../src/catalog/catalog-store.js';
import { CatalogSync, type CatalogSyncLogger } from '../src/catalog/catalog-sync.js';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, suppliers } from '../src/db/schema.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SAMO_TRANSPORT_DEFAULTS, SamoTransport } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import type { TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { serveSyntheticCatalog } from './support/samo-catalog.js';

const TOKEN = 'fake-samo-token-limits';
const KEYS = ['search.supplierConcurrency', 'search.supplierMaxResponseMebibytes'];
const quiet: CatalogSyncLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
};

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

/**
 * The «Поиск» settings applied to supplier requests: the web process with Kompas on the fake SAMO
 * server and two settings stored before its first read of them.
 */
describe('the limits of supplier requests', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let kompas: TravelSupplier;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    db = app.get<Db>(DATABASE);
    await db.insert(settings).values([
      { key: 'search.supplierConcurrency', value: 1 },
      { key: 'search.supplierMaxResponseMebibytes', value: 1 },
    ]);
    const service = app.get(SuppliersService);
    kompas = service.adapterFor((await service.findByCode('kompas'))!)!;
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await db.delete(settings).where(inArray(settings.key, KEYS));
    await app.close();
    await fake.close();
  });

  it('sends a supplier as many requests at a time as the setting allows', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });

    await Promise.all([kompas.listDepartures(), kompas.listDepartures(), kompas.listDepartures()]);

    expect(fake.requests).toHaveLength(3);
    expect(fake.maxInFlight).toBe(1);
  });

  it('refuses an answer longer than the setting allows', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      raw: 'x'.repeat(1024 * 1024 + 1),
      contentType: 'application/json',
    });

    const error = await supplierError(kompas.listDepartures());

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 1048576 bytes',
    });
  });

  it('keeps as many requests of a catalog sync under way as it is told', async () => {
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    const sync = new CatalogSync(new CatalogStore(db, pool), quiet);
    // The transport allows more than the sync is told: what the server sees is the sync's limit.
    const adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'test-limits',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency: 4 }),
      }),
    );
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-limits', name: 'Test Limits', adapter: 'samo', envIndex: 9 })
      .returning();
    const supplier = { id: row!.id, code: row!.code };
    try {
      const inFlightWith = async (requestsAtATime: number): Promise<number> => {
        fake.reset();
        serveSyntheticCatalog(fake, {
          departures: 2,
          countries: 2,
          resortsPerCountry: 1,
          hotelsPerCountry: 1,
          meals: 1,
        });
        // Every list of a country takes a while, so the requests of a country overlap.
        for (const action of ['SearchTour_TOWNS', 'SearchTour_MEALS', 'SearchTour_HOTELS']) {
          fake.reply(action, { delayMs: 30, json: { [action]: [] } });
        }
        await sync.sync(supplier, adapter, undefined, requestsAtATime);
        return fake.maxInFlight;
      };

      expect(await inFlightWith(1)).toBe(1);
      expect(await inFlightWith(3)).toBe(3);
    } finally {
      await db.delete(suppliers).where(eq(suppliers.id, supplier.id));
    }
  });
});
