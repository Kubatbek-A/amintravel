import type { TestingModule } from '@nestjs/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  destinationCalendar,
  supplierDepartures,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import {
  awayDirections,
  DestinationCalendar,
  departuresShown,
} from '../src/destinations/destination-calendar.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierState } from '../src/suppliers/suppliers.service.js';
import type { SupplierTour, TravelSupplier } from '../src/suppliers/travel-supplier.js';
import {
  clearSearchCatalog,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The night's read of what the directions sell (stage 6, part 5k): the directions from Bishkek and
 * Almaty of the catalog (the seed: Kompas — Turkey `6` and Egypt `5` from Bishkek `1`, Turkey from
 * Osh `2`, not read; Crystal Bay — Turkey `60` and the Emirates `61` from Bishkek `7`).
 */
describe('DestinationCalendar', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let calls: string[];

  const logger = { info: () => undefined, warn: () => undefined };
  const state = (id: string, code: string, enabled = true): SupplierState => ({
    id,
    code,
    name: code,
    adapter: 'samo',
    envIndex: code === 'kompas' ? 1 : 2,
    enabled,
    configured: true,
  });
  const fake = (
    tours: Record<string, SupplierTour[] | 'timeout'>,
    dates: (country: string, tourIds: readonly string[]) => string[],
  ): Partial<TravelSupplier> => ({
    capabilities: new Set(['reference', 'calendar']),
    listTours: (departure, country) => {
      calls.push(`tours ${departure}:${country}`);
      const listed = tours[country];
      if (listed === 'timeout') {
        return Promise.reject(new SupplierError({ code: 'timeout', action: 'SearchTour_TOURS' }));
      }
      return Promise.resolve({ items: listed ?? [], skipped: 0, problems: [] });
    },
    listCheckIns: (departure, country, tourIds = []) => {
      calls.push(`checkin ${departure}:${country}:${tourIds.join(',')}`);
      return Promise.resolve(dates(country, tourIds));
    },
  });
  const calendar = (crystalEnabled = true) => {
    const adapters = new Map<string, Partial<TravelSupplier>>([
      [
        ids.kompas,
        fake(
          {
            '6': [
              {
                externalId: '11',
                name: 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)',
              },
            ],
            '5': [
              { externalId: '21', name: 'EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)' },
              { externalId: '22', name: 'EG: Шарм-Эль-Шейх из Бишкека (GDS)' },
            ],
          },
          (country, tourIds) =>
            country === '5'
              ? tourIds.length === 0
                ? ['2026-12-04', '2026-12-05', '2026-12-11']
                : ['2026-12-04', '2026-12-11']
              : ['2026-12-01', '2026-12-02'],
        ),
      ],
      [
        ids.crystalbay,
        fake({ '60': 'timeout', '61': [{ externalId: '31', name: 'Bishkek Dubai' }] }, () => [
          '2026-12-20',
        ]),
      ],
    ]);
    return new DestinationCalendar(
      db,
      {
        list: () =>
          Promise.resolve([
            state(ids.kompas, 'kompas'),
            state(ids.crystalbay, 'crystalbay', crystalEnabled),
          ]),
        adapterFor: (supplier) => adapters.get(supplier.id) as TravelSupplier | undefined,
      },
      logger as never,
    );
  };

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [] });
    db = moduleRef.get<Db>(DATABASE);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
  });

  afterAll(async () => {
    await db.delete(destinationCalendar);
    await clearSearchCatalog(db, ids);
    await moduleRef.close();
  });

  beforeEach(async () => {
    calls = [];
    await db.delete(destinationCalendar);
    await seedSearchCatalog(db, ids);
  });

  it('reads the directions from Bishkek and Almaty, keeps a failed one, drops one no longer read', async () => {
    const old = { checkedAt: new Date('2026-11-01T00:30:00Z'), dates: ['2026-12-10'] };
    await db.insert(destinationCalendar).values([
      // Crystal Bay's Turkey of the night before: its read fails tonight and it stays.
      { supplierId: ids.crystalbay, departureExternalId: '7', countryExternalId: '60', ...old },
      // Kompas's Turkey from Osh: Osh is not read, the row goes.
      { supplierId: ids.kompas, departureExternalId: '2', countryExternalId: '6', ...old },
    ]);

    const result = await calendar().sync();

    expect(result).toEqual({ directions: 3, failed: 1, removed: 1 });
    // The days of any tour, then of the block ones; none asked for a direction without a block tour.
    expect(calls).toEqual([
      'tours 1:5',
      'checkin 1:5:',
      'checkin 1:5:21',
      'tours 1:6',
      'checkin 1:6:',
      'tours 7:60',
      'tours 7:61',
      'checkin 7:61:',
    ]);
    const egypt = await db
      .select()
      .from(destinationCalendar)
      .where(eq(destinationCalendar.countryExternalId, '5'));
    expect(egypt).toMatchObject([
      {
        // The tours with their ids (stage 10, part 34b): the search asks them by `TOURS`.
        tours: [
          { id: '21', name: 'EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)' },
          { id: '22', name: 'EG: Шарм-Эль-Шейх из Бишкека (GDS)' },
        ],
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
        otherTours: ['EG: Шарм-Эль-Шейх из Бишкека (GDS)'],
        blockDates: ['2026-12-04', '2026-12-11'],
        dates: ['2026-12-04', '2026-12-05', '2026-12-11'],
      },
    ]);
    const kept = await db
      .select({ dates: destinationCalendar.dates })
      .from(destinationCalendar)
      .where(eq(destinationCalendar.countryExternalId, '60'));
    expect(kept).toEqual([{ dates: ['2026-12-10'] }]);

    const december = await calendar().forWindow({
      from: '2026-12-01',
      to: '2026-12-31',
      departure: 'Бишкек',
    });
    expect(december.map((option) => option.country)).toEqual(['Египет', 'Турция', 'ОАЭ']);
    expect(december[0]!.departures).toEqual([
      {
        departure: 'Бишкек',
        blockDates: ['2026-12-04', '2026-12-11'],
        otherDays: 1,
        otherDates: [expect.stringMatching(/^2026-12-\d{2}$/)],
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
        otherTours: ['EG: Шарм-Эль-Шейх из Бишкека (GDS)'],
      },
    ]);
    // Turkey of both suppliers as one country: Kompas's two days and Crystal Bay's kept one.
    expect(december[1]!.departures[0]).toMatchObject({ blockDates: [], otherDays: 3 });
  });

  it('leaves a switched-off supplier out of the read and of the answer', async () => {
    await calendar(false).sync();
    expect(calls.some((call) => call.includes(' 7:'))).toBe(false);
    await db.insert(destinationCalendar).values({
      supplierId: ids.crystalbay,
      departureExternalId: '7',
      countryExternalId: '61',
      dates: ['2026-12-20'],
      checkedAt: new Date(),
    });
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.crystalbay));
    try {
      const december = await calendar(false).forWindow({
        from: '2026-12-01',
        to: '2026-12-31',
        departure: 'Бишкек',
      });
      expect(december.map((option) => option.country)).toEqual(['Египет', 'Турция']);
    } finally {
      await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, ids.crystalbay));
    }
  });

  it('gives the countries of both cities, and the AI is told those of Almaty only where Bishkek sells them otherwise (stage 10, part 6)', async () => {
    const checkedAt = new Date();
    // Kompas's Almaty (`3`) as the calendar has it: its rows are read whatever the catalog says.
    await db.insert(destinationCalendar).values([
      {
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '5',
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
        blockDates: ['2026-12-04'],
        dates: ['2026-12-04'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '3',
        countryExternalId: '5',
        blockTours: ['EG: Шарм-Эль-Шейх из Алматы (BLOCK)'],
        blockDates: ['2026-12-05'],
        dates: ['2026-12-05'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '6',
        otherTours: ['TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)'],
        dates: ['2026-12-01'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '3',
        countryExternalId: '6',
        blockTours: ['TR: Анталия из Алматы (BLOCK: Air Astana)'],
        blockDates: ['2026-12-06'],
        dates: ['2026-12-06'],
        checkedAt,
      },
    ]);

    const december = await calendar().forWindow({
      from: '2026-12-01',
      to: '2026-12-31',
      departure: 'Бишкек',
    });
    const cities = (options: typeof december) =>
      options.map((option) => [
        option.country,
        option.departures.map((departure) => departure.departure),
      ]);

    expect(cities(december)).toEqual([
      ['Египет', ['Бишкек', 'Алматы']],
      ['Турция', ['Бишкек', 'Алматы']],
    ]);
    expect(cities(departuresShown(december, 'Бишкек', ['Алматы']))).toEqual([
      ['Египет', ['Бишкек']],
      ['Турция', ['Бишкек', 'Алматы']],
    ]);
  });

  it('gives the routes of the cities with their rows: nothing departs from Bishkek to Turkey, Almaty has departures (stage 10, part 95)', async () => {
    // Almaty of Kompas sells Turkey (the seed has the city switched off and no route from it).
    await db
      .update(supplierDepartures)
      .set({ active: true })
      .where(
        and(eq(supplierDepartures.supplierId, ids.kompas), eq(supplierDepartures.externalId, '3')),
      );
    await db
      .insert(supplierRoutes)
      .values({ supplierId: ids.kompas, departureExternalId: '3', countryExternalId: '6' });
    const checkedAt = new Date();
    await db.insert(destinationCalendar).values([
      // Turkey of both suppliers from Bishkek: no day of departure.
      { supplierId: ids.kompas, departureExternalId: '1', countryExternalId: '6', checkedAt },
      { supplierId: ids.crystalbay, departureExternalId: '7', countryExternalId: '60', checkedAt },
      // Egypt from Bishkek has a day ahead: the night's read of the city is not an empty one.
      {
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '5',
        dates: ['2099-06-05'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '3',
        countryExternalId: '6',
        dates: ['2099-06-01'],
        checkedAt,
      },
    ]);

    const routes = await calendar().routesFrom(['Бишкек', 'Алматы']);

    // Every route of the cities, those without a row too (Egypt, the Emirates); not Osh.
    expect(
      routes
        .map(
          (one) =>
            `${one.departure}:${one.country}:${one.dates === null ? 'none' : one.dates.join(',')}`,
        )
        .sort(),
    ).toEqual([
      'Алматы:Турция:2099-06-01',
      'Бишкек:Египет:2099-06-05',
      'Бишкек:ОАЭ:none',
      'Бишкек:Турция:',
      'Бишкек:Турция:',
    ]);
    expect(
      awayDirections(routes, {
        home: 'Бишкек',
        others: ['Алматы'],
        today: '2026-12-11',
        now: new Date(),
      }),
    ).toEqual([{ country: 'Турция', from: 'Алматы' }]);
    expect(await calendar().routesFrom([])).toEqual([]);
  });
});
