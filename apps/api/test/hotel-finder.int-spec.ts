import type { TestingModule } from '@nestjs/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  hotelMatches,
  supplierCountries,
  supplierHotels,
  supplierResorts,
  suppliers,
} from '../src/db/schema.js';
import { HotelFinder } from '../src/search/hotel-finder.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import {
  clearSearchCatalog,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The hotel the customer names (stage 9, part 1): the catalogs of both suppliers — the Emirates at
 * both, a hotel of Kompas paired with its copy at Crystal Bay —, the words of the name, the Latin
 * spellings of a Cyrillic one, the stars left out, the suppliers switched off and the hotels gone.
 */
describe('HotelFinder', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let finder: HotelFinder;

  const names = (found: { name: string }[]) => found.map((one) => one.name);

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [SearchCoreModule] });
    db = moduleRef.get<Db>(DATABASE);
    finder = moduleRef.get(HotelFinder);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
  });

  beforeEach(async () => {
    await db.delete(hotelMatches);
    await db.update(suppliers).set({ enabled: true });
    await seedSearchCatalog(db, ids);
    await db
      .insert(supplierCountries)
      .values([{ supplierId: ids.kompas, externalId: '9', name: 'ОАЭ', latinName: 'UAE' }]);
    await db.insert(supplierResorts).values([
      { supplierId: ids.kompas, externalId: '90', countryExternalId: '9', name: 'Дубай' },
      { supplierId: ids.kompas, externalId: '91', countryExternalId: '9', name: 'Аджман' },
      { supplierId: ids.crystalbay, externalId: '610', countryExternalId: '61', name: 'Дубай' },
    ]);
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '7001',
        countryExternalId: '9',
        resortExternalId: '90',
        name: 'Wyndham Dubai Marina',
        stars: '****',
      },
      {
        supplierId: ids.kompas,
        externalId: '7002',
        countryExternalId: '9',
        resortExternalId: '91',
        name: 'Wyndham Garden Ajman',
        stars: '****',
      },
      {
        supplierId: ids.kompas,
        externalId: '7003',
        countryExternalId: '9',
        resortExternalId: '90',
        name: 'Ramada Plaza Jumeirah',
        stars: '*****',
      },
      {
        supplierId: ids.kompas,
        externalId: '7004',
        countryExternalId: '6',
        resortExternalId: '51',
        name: 'Rixos Premium Tekirova',
        stars: '*****',
      },
      {
        supplierId: ids.kompas,
        externalId: '7005',
        countryExternalId: '9',
        resortExternalId: '90',
        name: 'Wyndham Old Tower',
        stars: '****',
        active: false,
      },
      {
        supplierId: ids.crystalbay,
        externalId: '8001',
        countryExternalId: '61',
        resortExternalId: '610',
        name: 'WYNDHAM DUBAI MARINA 4*',
        stars: '4*',
      },
    ]);
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '8001',
      twinSupplierId: ids.kompas,
      twinExternalId: '7001',
      score: 0.95,
    });
  });

  afterAll(async () => {
    await db.delete(hotelMatches);
    await db.update(suppliers).set({ enabled: true });
    await db.delete(supplierHotels).where(eq(supplierHotels.externalId, '7005'));
    await clearSearchCatalog(db, ids);
    await moduleRef.close();
  });

  it('finds every hotel with the name, and no other hotel of the chain or the place', async () => {
    const found = await finder.find('Wyndham');

    expect(names(found)).toEqual(['Wyndham Dubai Marina', 'Wyndham Garden Ajman']);
    expect(found.every((one) => !one.exact)).toBe(true);
    expect(names(await finder.find('Ramada'))).toEqual(['Ramada Plaza Jumeirah']);
  });

  it('gives one hotel for its whole name, at both suppliers that have it', async () => {
    const found = await finder.find('wyndham dubai marina');

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      key: `${ids.kompas}:7001`,
      name: 'Wyndham Dubai Marina',
      stars: '4*',
      resort: 'Дубай',
      country: 'ОАЭ',
      exact: true,
    });
    expect(
      found[0]!.at.sort((one, other) => one.hotelExternalId.localeCompare(other.hotelExternalId)),
    ).toEqual([
      { supplierId: ids.kompas, hotelExternalId: '7001' },
      { supplierId: ids.crystalbay, hotelExternalId: '8001' },
    ]);
  });

  it('finds a name written in Cyrillic, and a part of a word', async () => {
    expect(names(await finder.find('виндхам'))).toContain('Wyndham Dubai Marina');
    expect(names(await finder.find('Wyndh Marina'))).toEqual(['Wyndham Dubai Marina']);
    expect(names(await finder.find('риксос'))).toEqual(['Rixos Premium Tekirova']);
  });

  it('does not lose a hotel for the stars and the empty words of the request', async () => {
    expect(names(await finder.find('Rixos 5*'))).toEqual(['Rixos Premium Tekirova']);
    expect(names(await finder.find('отель Rixos 5 звезд'))).toEqual(['Rixos Premium Tekirova']);
  });

  it('narrows by a country it knows, and not by one it does not know', async () => {
    expect(names(await finder.find('Wyndham', { country: 'Турция' }))).toEqual([]);
    expect(names(await finder.find('Wyndham', { country: 'оаэ', resort: 'Аджман' }))).toEqual([
      'Wyndham Garden Ajman',
    ]);
    expect(await finder.find('Wyndham', { country: 'Атлантида' })).toHaveLength(2);
  });

  it('leaves out a supplier switched off and a hotel no longer sold', async () => {
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.crystalbay));

    const found = await finder.find('Wyndham Dubai Marina');

    expect(found).toHaveLength(1);
    expect(found[0]!.at).toEqual([{ supplierId: ids.kompas, hotelExternalId: '7001' }]);
    expect(names(await finder.find('Wyndham Old Tower'))).not.toContain('Wyndham Old Tower');
  });

  it('finds nothing for a request without a word of three letters', async () => {
    expect(await finder.find('ab')).toEqual([]);
    expect(await finder.find('5* отель')).toEqual([]);
  });

  it('finds a hotel whose name shares a common word with hundreds of others', async () => {
    const many = Array.from({ length: 450 }, (_, at) => ({
      supplierId: ids.kompas,
      externalId: `95${String(at).padStart(3, '0')}`,
      countryExternalId: '9',
      resortExternalId: '90',
      name: `Grand Hotel ${String(at).padStart(3, '0')}`,
    }));
    await db.insert(supplierHotels).values([
      ...many,
      {
        supplierId: ids.kompas,
        externalId: '95999',
        countryExternalId: '9',
        resortExternalId: '90',
        name: 'Grand Zeta',
      },
    ]);
    try {
      const found = await finder.find('Grand Zeta');

      expect(names(found)).toEqual(['Grand Zeta']);
      expect(found[0]!.exact).toBe(true);
    } finally {
      await db.delete(supplierHotels).where(sql`${supplierHotels.externalId} like '95%'`);
    }
  });

  it('takes a name alike by its letters when no name has every word', async () => {
    expect(names(await finder.find('Wyndam Marina'))).toContain('Wyndham Dubai Marina');
  });
});
