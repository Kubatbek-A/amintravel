import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { hotelLinks, supplierHotelDetails, supplierHotels, suppliers } from '../src/db/schema.js';
import { KOMPAS_PAGES_DEFAULTS, KompasPages } from '../src/hotels/kompas-pages.js';
import type { HotelMatches } from '../src/hotels/hotel-matches.js';
import type { QueueService } from '../src/queue/queue.module.js';
import { HotelDetails, type HotelRef } from '../src/search/hotel-details.js';
import type { SupplierState, SuppliersService } from '../src/suppliers/suppliers.service.js';
import { settingsStub } from './support/worker-test-module.js';

const FIXTURES = path.resolve(import.meta.dirname, 'fixtures/kompas');
const PAGE = readFileSync(path.join(FIXTURES, 'hotel-page.html'), 'utf8');
const SITEMAP = readFileSync(path.join(FIXTURES, 'sitemap.xml'), 'utf8');
const INTERVAL_MS = 300;

/** A stand-in for kompastour.com: the fixtures by path, a redirect for a hotel that is gone, a failure. */
function fakeKompas() {
  const requests: { path: string; at: number; done: number }[] = [];
  const server = createServer((request, response) => {
    const entry = { path: request.url ?? '', at: Date.now(), done: 0 };
    requests.push(entry);
    response.on('finish', () => {
      entry.done = Date.now();
    });
    const reply = (
      status: number,
      type: string,
      body: string,
      headers: Record<string, string> = {},
    ) => {
      response.writeHead(status, { 'content-type': type, ...headers });
      response.end(body);
    };
    switch (request.url) {
      case '/kg/rus/country/china/hainan/sunny_bay_resort/':
        return reply(200, 'text/html; charset=UTF-8', PAGE);
      case '/kg/rus/country/china/hainan/gone_hotel/':
        return reply(302, 'text/html', '', { location: '/kg/rus/country/' });
      case '/kg/rus/country/china/hainan/broken_hotel/':
        return reply(500, 'text/html', 'error');
      case '/kg/rus/country/china/hainan/json_hotel/':
        return reply(200, 'application/json', '{}');
      case '/kg/rus/sitemap/':
        return reply(200, 'text/xml;charset=UTF-8', SITEMAP);
      default:
        return reply(404, 'text/html', 'no');
    }
  });
  return { server, requests };
}

describe('KompasPages and HotelDetails over the pages of Kompas (stage 6, part 5c)', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompas: string;
  let crystal: string;
  let fake: ReturnType<typeof fakeKompas>;
  let site: string;
  let queued: { queue: string; data: unknown; key: string | undefined }[];
  let logs: { level: string; fields: Record<string, unknown>; message: string }[];
  let pages: KompasPages;
  let settings: { 'hotels.kompasPages': boolean };

  const kompasRef = (hotelExternalId: string): HotelRef => ({
    supplierId: kompas,
    hotelExternalId,
  });
  const crystalRef = (hotelExternalId: string): HotelRef => ({
    supplierId: crystal,
    hotelExternalId,
  });
  const page = (slug: string) => `${site}/kg/rus/country/china/hainan/${slug}/`;
  const setPage = (hotel: HotelRef, url: string) =>
    db
      .insert(hotelLinks)
      .values({
        supplierId: hotel.supplierId,
        externalId: hotel.hotelExternalId,
        pageUrl: url,
        pageSource: 'offer',
      })
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: { pageUrl: url, pageSource: 'offer' },
      });
  const detailsRows = () =>
    db
      .select({
        supplierId: supplierHotelDetails.supplierId,
        externalId: supplierHotelDetails.externalId,
        status: supplierHotelDetails.status,
        source: supplierHotelDetails.source,
      })
      .from(supplierHotelDetails)
      .orderBy(supplierHotelDetails.externalId);
  const service = () => {
    const matches = {
      canonical: (hotel: HotelRef) =>
        Promise.resolve(
          hotel.supplierId === crystal && hotel.hotelExternalId === '9501'
            ? kompasRef('9001')
            : hotel,
        ),
    } as Pick<HotelMatches, 'canonical'>;
    const supplierService = {
      findById: (id: string) =>
        Promise.resolve(
          id === kompas
            ? ({ id, code: 'kompas' } as SupplierState)
            : id === crystal
              ? ({ id, code: 'crystalbay' } as SupplierState)
              : undefined,
        ),
      adapterFor: () => undefined,
    } as unknown as SuppliersService;
    return new HotelDetails(
      db,
      supplierService,
      { warn: (fields, message) => logs.push({ level: 'warn', fields, message }) },
      matches,
      pages,
      settingsStub(settings),
    );
  };

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    kompas = rows.find((row) => row.code === 'kompas')!.id;
    crystal = rows.find((row) => row.code === 'crystalbay')!.id;
    fake = fakeKompas();
    await new Promise<void>((resolve) => fake.server.listen(0, '127.0.0.1', resolve));
    site = `http://127.0.0.1:${(fake.server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      fake.server.close((error) => (error ? reject(error) : resolve())),
    );
    await db.delete(supplierHotelDetails);
    await db.delete(hotelLinks);
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9001')));
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9009')));
    await pool.end();
  });

  beforeEach(async () => {
    await db.delete(supplierHotelDetails);
    await db.delete(hotelLinks);
    await db
      .insert(supplierHotels)
      .values([
        {
          supplierId: kompas,
          externalId: '9001',
          countryExternalId: '6',
          resortExternalId: '50',
          name: 'Sunny Bay Resort',
          latinName: 'Sunny Bay Resort',
          stars: '****',
          starGroupKeys: [],
        },
        {
          supplierId: kompas,
          externalId: '9009',
          countryExternalId: '6',
          resortExternalId: '50',
          name: 'Другой отель',
          stars: '***',
          starGroupKeys: [],
        },
      ])
      .onConflictDoNothing();
    fake.requests.length = 0;
    queued = [];
    logs = [];
    settings = { 'hotels.kompasPages': true };
    const queue = {
      enqueue: (
        definition: { name: string },
        data: unknown,
        options: { singletonKey?: string } = {},
      ) => {
        queued.push({ queue: definition.name, data, key: options.singletonKey });
        return Promise.resolve('job');
      },
    } as unknown as Pick<QueueService, 'enqueue'>;
    pages = new KompasPages(
      db,
      queue,
      { ...KOMPAS_PAGES_DEFAULTS, site, minIntervalMs: INTERVAL_MS, timeoutMs: 2_000 },
      {
        info: (fields: Record<string, unknown>, message: string) =>
          logs.push({ level: 'info', fields, message }),
        warn: (fields: Record<string, unknown>, message: string) =>
          logs.push({ level: 'warn', fields, message }),
      },
    );
  });

  afterEach(() => {
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
      expect(JSON.stringify(log)).not.toContain(site);
    }
  });

  it('reads the page of a hotel of Kompas now for the AI, keeps it for 30 days, and reads it once', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    const first = await service().forOffer(kompasRef('9001'), 5_000, 'read');
    const second = await service().forOffer(kompasRef('9001'), 5_000, 'read');

    expect(first).toMatchObject({
      status: 'found',
      source: 'page',
      address: '12, Coast Road, Sanya Bay',
      location: 'Расстояние до моря: 1-я береговая линия; Пляж: Песчаный',
      transfer: null,
      notes: 'check in: 15:00 | check out: 12:00\nЕсть депозит: 100 USD',
      amenities: [
        { group: 'Инфраструктура', name: 'Бассейн' },
        { group: 'Инфраструктура', name: 'Конференц-зал' },
        { group: 'Расстояние до моря', name: '1-я береговая линия' },
        { group: 'Пляж', name: 'Песчаный' },
      ],
      photos: [
        { url: 'https://kompastour.com/useruploads/hotels/hotel_aaa111.jpg' },
        { url: 'https://kompastour.com/useruploads/hotels/hotel_bbb222.jpg' },
      ],
    });
    expect((first as { rooms: unknown[] }).rooms).toHaveLength(2);
    expect(second).toEqual(first);
    expect(fake.requests.map((request) => request.path)).toEqual([
      '/kg/rus/country/china/hainan/sunny_bay_resort/',
    ]);
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9001', status: 'found', source: 'page' },
    ]);
    expect(queued).toEqual([]);
  });

  it('gives a hotel of Crystal Bay the page of its twin at Kompas, under the twin’s row', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    const twin = await service().forOffer(crystalRef('9501'), 5_000, 'read');
    const own = await service().forOffer(crystalRef('9502'), 5_000, 'read');

    expect(twin).toMatchObject({
      status: 'found',
      source: 'page',
      address: '12, Coast Road, Sanya Bay',
    });
    // Nothing known of a hotel without a twin: its supplier's descriptions are off.
    expect(own).toEqual({ status: 'off' });
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9001', status: 'found', source: 'page' },
    ]);
  });

  it('in the web role puts the reading in the queue and answers with what it has', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    const first = await service().forOffer(kompasRef('9001'), 5_000);

    expect(first).toEqual({ status: 'unavailable' });
    expect(fake.requests).toEqual([]);
    expect(queued).toEqual([
      {
        queue: 'hotel.page',
        data: { supplierId: kompas, externalId: '9001' },
        key: `${kompas}:9001`,
      },
    ]);
  });

  it('keeps «no page» for a hotel the site redirects, and pauses a hotel the site fails on', async () => {
    await setPage(kompasRef('9001'), page('gone_hotel'));
    await setPage(kompasRef('9009'), page('broken_hotel'));

    const details = service();
    const gone = await details.forOffer(kompasRef('9001'), 5_000, 'read');
    const goneAgain = await details.forOffer(kompasRef('9001'), 5_000, 'read');
    const broken = await details.forOffer(kompasRef('9009'), 5_000, 'read');
    const brokenAgain = await details.forOffer(kompasRef('9009'), 5_000, 'read');

    expect(gone).toEqual({ status: 'none' });
    expect(goneAgain).toEqual({ status: 'none' });
    expect(broken).toEqual({ status: 'unavailable' });
    expect(brokenAgain).toEqual({ status: 'unavailable' });
    expect(fake.requests.map((request) => request.path)).toEqual([
      '/kg/rus/country/china/hainan/gone_hotel/',
      '/kg/rus/country/china/hainan/broken_hotel/',
    ]);
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9001', status: 'none', source: 'page' },
    ]);
    expect(logs.filter((log) => log.message === 'hotel details not read')).toMatchObject([
      { fields: { hotel: '9009', code: 'page_unavailable' } },
    ]);
  });

  it('reads one page at a time, not sooner than the interval after the previous', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));
    await setPage(kompasRef('9009'), page('json_hotel'));

    const [one, two] = await Promise.all([
      service().forOffer(kompasRef('9001'), 5_000, 'read'),
      service().forOffer(kompasRef('9009'), 5_000, 'read'),
    ]);

    expect(one).toMatchObject({ status: 'found' });
    expect(two).toEqual({ status: 'unavailable' });
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[1]!.at - fake.requests[0]!.done).toBeGreaterThanOrEqual(INTERVAL_MS - 20);
    expect(logs.map((log) => log.fields['code'])).toContain('page_not_html');
  });

  it('forgets a page that is another hotel’s, and reads nothing while the pages are switched off', async () => {
    await setPage(kompasRef('9009'), page('sunny_bay_resort'));

    const mismatch = await service().forOffer(kompasRef('9009'), 5_000, 'read');

    expect(mismatch).toEqual({ status: 'unavailable' });
    expect(await pages.pageUrl(kompasRef('9009'))).toBeNull();
    expect(logs.map((log) => log.fields['code'])).toContain('page_mismatch');

    settings = { 'hotels.kompasPages': false };
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));
    expect(await service().forOffer(kompasRef('9001'), 5_000, 'read')).toEqual({ status: 'off' });
    expect(fake.requests).toHaveLength(1);
  });

  it('remembers the pages of the offers of Kompas and of the site map, the first known one staying', async () => {
    const remembered = await pages.rememberPages(
      [
        {
          supplierId: kompas,
          hotelExternalId: '9001',
          hotelName: 'Sunny Bay Resort',
          resortName: 'Хайнань',
          stars: 4,
          raw: {
            hotelUrl:
              'https://kompastour.com/hotel_redirect.php?redirect_url=/china/hainan/sunny_bay_resort/',
          },
        },
        {
          supplierId: kompas,
          hotelExternalId: '9002',
          hotelName: 'X',
          resortName: 'Y',
          stars: null,
          raw: {},
        },
        {
          supplierId: crystal,
          hotelExternalId: '9501',
          hotelName: 'Z',
          resortName: 'Y',
          stars: null,
          raw: { hotelUrl: 'https://kompastour.com/hotel_redirect.php?redirect_url=/a/b/c/' },
        },
      ] as never,
      kompas,
    );
    const fromMap = await pages.setPages([
      { hotel: kompasRef('9001'), url: `${site}/kg/rus/country/china/hainan/other/` },
      { hotel: kompasRef('9009'), url: `${site}/kg/rus/country/china/hainan/other_hotel/` },
    ]);

    expect(remembered).toBe(1);
    expect(fromMap).toBe(2);
    expect(await pages.pageUrl(kompasRef('9001'))).toBe(
      `${site}/kg/rus/country/china/hainan/sunny_bay_resort/`,
    );
    expect(await pages.pageUrl(kompasRef('9009'))).toBe(
      `${site}/kg/rus/country/china/hainan/other_hotel/`,
    );
    expect(await pages.pageUrl(kompasRef('9002'))).toBeNull();
    const rows = await db
      .select({
        externalId: hotelLinks.externalId,
        source: hotelLinks.pageSource,
        name: hotelLinks.name,
      })
      .from(hotelLinks)
      .orderBy(hotelLinks.externalId);
    expect(rows).toEqual([
      { externalId: '9001', source: 'offer', name: 'Sunny Bay Resort' },
      { externalId: '9009', source: 'sitemap', name: null },
    ]);
    expect((await pages.sitemap()).map((entry) => entry.slug)).toEqual([
      'sunny_bay_resort',
      'blue_lagoon_hotel',
      'sunny_bay_resort',
      'the_palmy_phuquoc_resort_spa',
    ]);
  });
});
