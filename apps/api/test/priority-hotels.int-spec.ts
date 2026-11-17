import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  priorityHotels,
  searches,
  supplierCountries,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';

/**
 * The marks of the agency's list for the hotels of a search (stage 10, part 1), over the first rows
 * of migration 0053 in the database of the run: by the names of a hotel, within its country as the
 * catalogs name it.
 */
describe('the agency hotels of a search', () => {
  let pool: pg.Pool;
  let db: Db;
  let service: PriorityHotels;
  let kompas: string;
  const searchIds: string[] = [];

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    service = new PriorityHotels(db);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    await db.insert(supplierCountries).values([
      { supplierId: kompas, externalId: '9901', name: 'Таиланд', latinName: 'Thailand' },
      {
        supplierId: kompas,
        externalId: '9902',
        name: 'Объединённые Арабские Эмираты',
        latinName: 'UAE',
      },
    ]);
  });

  afterAll(async () => {
    await db
      .delete(supplierCountries)
      .where(
        and(
          eq(supplierCountries.supplierId, kompas),
          inArray(supplierCountries.externalId, ['9901', '9902']),
        ),
      );
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await pool.end();
  });

  it('marks the hotels of a search by their names: a hotel, a chain, one advised last, none', async () => {
    const marks = await service.marksFor('Турция', [
      { key: 'k1', name: 'Corendon Playa Kemer' },
      { key: 'k2', name: 'Rixos Downtown Antalya' },
      { key: 'k3', name: 'Sunny Hill Alanya' },
      { key: 'k4', name: 'Rixos Sungate 5*' },
      { key: 'k5', name: 'Orange County Resort Kemer' },
    ]);

    expect(Object.fromEntries(marks)).toEqual({
      k1: {
        mark: 'first',
        adultsOnlyFrom: null,
        note: 'турфирма советует в первую очередь; средний и выше среднего; молодёжный отель',
      },
      k2: {
        mark: 'first',
        adultsOnlyFrom: null,
        note: 'турфирма советует в первую очередь; премиум',
      },
      k4: {
        mark: 'last',
        adultsOnlyFrom: null,
        note: 'турфирма советует в последнюю очередь; премиум; устаревший',
      },
      k5: {
        mark: 'listed',
        adultsOnlyFrom: 18,
        note: 'турфирма советует; средний и выше среднего; только для взрослых, с 18 лет',
      },
    });
  });

  it('takes any name of a hotel, and the country as the customer or a catalog writes it', async () => {
    const hotel = [
      { key: 'k', name: 'Crystal Copy' },
      { key: 'k', name: 'SUNPRIME KAMALA BEACH' },
    ];

    expect((await service.marksFor('Тайланд', hotel)).get('k')?.adultsOnlyFrom).toBe(16);
    expect((await service.marksFor('Thailand', hotel)).get('k')?.adultsOnlyFrom).toBe(16);
    expect((await service.marksFor('Турция', hotel)).size).toBe(0);
    // «UAE» is the Latin name of a row whose other name is not «ОАЭ»: not the agency's «ОАЭ».
    expect((await service.marksFor('UAE', [{ key: 'k', name: 'Burj Al Arab' }])).size).toBe(0);
    expect((await service.marksFor('ОАЭ', [{ key: 'k', name: 'Burj Al Arab' }])).size).toBe(1);
    expect(await service.marksFor('Турция', [])).toEqual(new Map());
  });

  it('takes the surest match of the names of one hotel: its own row before its chain', async () => {
    const marks = await service.marksFor('Турция', [
      { key: 'k', name: 'Rixos Premium Belek' },
      { key: 'k', name: 'Rixos Sungate' },
    ]);

    expect(marks.get('k')?.mark).toBe('last');
  });

  it('reads no row switched off', async () => {
    await db
      .update(priorityHotels)
      .set({ active: false })
      .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    try {
      expect((await service.marksFor('Турция', [{ key: 'k', name: 'Lago Hotel' }])).size).toBe(0);
    } finally {
      await db
        .update(priorityHotels)
        .set({ active: true })
        .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    }
    expect((await service.marksFor('Турция', [{ key: 'k', name: 'Lago Hotel' }])).size).toBe(1);
  });

  it('gives the note of the hotel of an offer by the country of its search', async () => {
    const [search] = await db
      .insert(searches)
      .values({
        query: {
          departure: 'Бишкек',
          country: 'Турция',
          resorts: [],
          checkIn: { from: '2026-12-01', to: '2026-12-01' },
          nights: { from: 7, to: 7 },
          adults: 2,
          childrenAges: [],
          meals: [],
          stars: [],
        },
        queryHash: 'priority-hotels-note',
        partial: false,
        resultCount: 0,
        supplierResults: [],
        durationMs: 1,
      })
      .returning();
    searchIds.push(search!.id);

    expect(await service.noteFor({ searchId: search!.id, hotelName: 'Lago Hotel' })).toBe(
      'турфирма советует в первую очередь; премиум',
    );
    expect(await service.noteFor({ searchId: search!.id, hotelName: 'Other Hotel' })).toBeNull();
    expect(
      await service.noteFor({
        searchId: '01923d4e-0000-7000-8000-000000000000',
        hotelName: 'Lago Hotel',
      }),
    ).toBeNull();

    // A supplier names the hotel in Russian: the Latin name of its catalog's row is matched too.
    await db.insert(supplierHotels).values({
      supplierId: kompas,
      externalId: '9911',
      countryExternalId: '9910',
      resortExternalId: '9910',
      name: 'Риксос Сангейт',
      latinName: 'Rixos Sungate',
    });
    try {
      const russian = { searchId: search!.id, hotelName: 'Риксос Сангейт' };
      expect(await service.noteFor(russian)).toBeNull();
      expect(
        await service.noteFor({ ...russian, supplierId: kompas, hotelExternalId: '9911' }),
      ).toBe('турфирма советует в последнюю очередь; премиум; устаревший');
    } finally {
      await db.delete(supplierHotels).where(eq(supplierHotels.externalId, '9911'));
    }
  });
});
