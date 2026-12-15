import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { hotelLinks, hotelMatches, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelSync } from '../src/hotels/hotel-sync.js';
import { KOMPAS_PAGES_DEFAULTS, KompasPages } from '../src/hotels/kompas-pages.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';
import type { TestingModule } from '@nestjs/testing';
import { SuppliersModule } from '../src/suppliers/suppliers.module.js';

const SITEMAP = readFileSync(
  path.resolve(import.meta.dirname, 'fixtures/kompas/sitemap.xml'),
  'utf8',
);

describe('the daily sync of the hotels (hotel.sync, stage 6, part 5c)', () => {
  let moduleRef: TestingModule;
  let pool: pg.Pool;
  let db: Db;
  let ids: SearchSuppliers;
  let server: Server;
  let site: string;
  let serveSitemap: boolean;
  /** The requests the site of Kompas got in a test. */
  let requests: number;
  let logs: { fields: Record<string, unknown>; message: string }[];

  const logger = {
    info: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
  };
  const sync = () => {
    const suppliersService = moduleRef.get(SuppliersService);
    const pages = new KompasPages(
      db,
      { enqueue: () => Promise.resolve('job') },
      { ...KOMPAS_PAGES_DEFAULTS, site, minIntervalMs: 0, timeoutMs: 2_000 },
      logger,
    );
    return new HotelSync(
      db,
      new HotelMatches(db, suppliersService, logger),
      pages,
      suppliersService,
      logger,
    );
  };

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [SuppliersModule] });
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    server = createServer((request, response) => {
      requests += 1;
      if (request.url === '/kg/rus/sitemap/' && serveSitemap) {
        response.writeHead(200, { 'content-type': 'text/xml;charset=UTF-8' });
        response.end(SITEMAP);
      } else {
        response.writeHead(503, { 'content-type': 'text/html' });
        response.end('down');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.delete(hotelMatches);
    await db.delete(hotelLinks);
    await db
      .delete(supplierHotels)
      .where(inArray(supplierHotels.externalId, ['9001', '9003', '9501']));
    await pool.end();
    await moduleRef.close();
  });

  beforeEach(async () => {
    logs = [];
    serveSitemap = true;
    requests = 0;
    await db.delete(hotelMatches);
    await db.delete(hotelLinks);
    await seedSearchCatalog(db, ids);
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '9001',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Sunny Bay Resort',
        latinName: 'Sunny Bay Resort',
        stars: '****',
        starGroupKeys: [],
      },
      {
        supplierId: ids.kompas,
        externalId: '9003',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Blue Lagoon Hotel',
        stars: '***',
        starGroupKeys: [],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9501',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Sunny Bay Hotel & Resort 4*',
        stars: '4*',
        starGroupKeys: [],
      },
    ]);
  });

  it('gives the hotels of Kompas their pages from the site map — only where one page fits — and matches the hotels', async () => {
    const result = await sync().run();

    // «sunny_bay_resort» is in two countries of the map: not taken; «blue_lagoon_hotel» once.
    expect(result).toMatchObject({
      sitemapPages: 4,
      sitemapFailed: false,
      sitemapSkipped: false,
      pagesSet: 1,
      pagesAmbiguous: 1,
      matching: { matched: 1 },
    });
    expect(result.hotelsWithoutPage).toBeGreaterThanOrEqual(2);
    const rows = await db
      .select({
        externalId: hotelLinks.externalId,
        url: hotelLinks.pageUrl,
        source: hotelLinks.pageSource,
      })
      .from(hotelLinks)
      .where(eq(hotelLinks.supplierId, ids.kompas));
    expect(rows).toEqual([
      {
        externalId: '9003',
        url: `${site}/kg/rus/country/china/hainan/blue_lagoon_hotel/`,
        source: 'sitemap',
      },
    ]);
    expect(
      await db
        .select()
        .from(hotelMatches)
        .where(
          and(eq(hotelMatches.supplierId, ids.crystalbay), eq(hotelMatches.externalId, '9501')),
        ),
    ).toHaveLength(1);
    const done = logs.find((log) => log.message === 'hotel sync done');
    expect(done?.fields).toMatchObject({ pagesSet: 1, pagesAmbiguous: 1 });
    expect(JSON.stringify(logs)).not.toContain('Sunny Bay');

    // A page known already is not touched; the next run has nothing new.
    const again = await sync().run();
    expect(again).toMatchObject({ pagesSet: 0, matching: { matched: 0 } });
  });

  it('goes on to the matching when the site map cannot be read', async () => {
    serveSitemap = false;

    const result = await sync().run();

    expect(result).toMatchObject({ sitemapFailed: true, pagesSet: 0, matching: { matched: 1 } });
    expect(logs.some((log) => log.message === 'hotel site map not read')).toBe(true);
  });

  it('asks nothing of the site of Kompas without the site map (the nightly syncs off, stage 10, part 108) and matches the hotels', async () => {
    const result = await sync().run(undefined, false);

    expect(requests).toBe(0);
    expect(result).toMatchObject({
      sitemapPages: 0,
      sitemapFailed: false,
      sitemapSkipped: true,
      hotelsWithoutPage: 0,
      pagesSet: 0,
      matching: { matched: 1 },
    });
    expect(await db.select().from(hotelLinks).where(eq(hotelLinks.supplierId, ids.kompas))).toEqual(
      [],
    );
  });
});
