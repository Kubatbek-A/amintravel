import { SETTINGS, type SettingKey } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { kgsRates, settings, settingsHistory, suppliers } from '../src/db/schema.js';
import { KgsRateUpdater } from '../src/kgs-rates/kgs-rate-updater.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierState } from '../src/suppliers/suppliers.service.js';
import type { SupplierCurrencyRate, TravelSupplier } from '../src/suppliers/travel-supplier.js';
import {
  clearSearchCatalog,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The som rates of Kompas (stage 10, part 59): what the job takes, what it refuses, what it leaves
 * alone. Kompas is a fake adapter; the settings are read from the table, as the job reads them.
 */
describe('KgsRateUpdater', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let pool: pg.Pool;
  let ids: SearchSuppliers;
  let answer: SupplierCurrencyRate[] | 'timeout';
  let calls: string[];
  const warnings: string[] = [];

  const KEYS: SettingKey[] = ['business.kgsRates', 'business.kgsRatesFromKompas'];
  const NOW = new Date('2026-12-07T19:00:00Z');
  const KOMPAS: SupplierCurrencyRate[] = [
    { from: 'USD', to: 'KGS', rate: 87.5 },
    { from: 'EUR', to: 'KGS', rate: 95.8 },
    { from: 'USD', to: 'KZT', rate: 454 },
  ];

  const updater = (enabled = true) => {
    const kompas: SupplierState = {
      id: ids.kompas,
      code: 'kompas',
      name: 'Kompas',
      adapter: 'samo',
      envIndex: 1,
      enabled,
      configured: true,
    };
    const adapter: Partial<TravelSupplier> = {
      listCurrencyRates: (departure, country) => {
        calls.push(`${departure}:${country}`);
        if (answer === 'timeout') {
          return Promise.reject(
            new SupplierError({ code: 'timeout', action: 'SearchTour_CURRENCIES' }),
          );
        }
        return Promise.resolve(answer);
      },
    };
    const current = async (key: SettingKey) => {
      const [row] = await db.select().from(settings).where(eq(settings.key, key));
      const parsed = SETTINGS[key].schema.safeParse(row?.value);
      return parsed.success ? parsed.data : SETTINGS[key].default;
    };
    return new KgsRateUpdater(
      db,
      pool,
      {
        findByCode: (code) => Promise.resolve(code === 'kompas' ? kompas : undefined),
        adapterFor: () => adapter as TravelSupplier,
      },
      { current, invalidate: () => undefined },
      { info: () => undefined, warn: (_fields, message) => warnings.push(message) },
    );
  };

  const stored = async () =>
    (await db.select().from(settings).where(eq(settings.key, 'business.kgsRates')))[0]?.value;
  const rows = () => db.select().from(kgsRates).orderBy(kgsRates.currency);

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [] });
    db = moduleRef.get<Db>(DATABASE);
    pool = moduleRef.get<pg.Pool>(DATABASE_POOL);
    const found = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: found.find((row) => row.code === 'kompas')!.id,
      crystalbay: found.find((row) => row.code === 'crystalbay')!.id,
    };
  });

  afterAll(async () => {
    await db.delete(kgsRates);
    await db.delete(settings).where(inArray(settings.key, KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, KEYS));
    await clearSearchCatalog(db, ids);
    await moduleRef.close();
  });

  beforeEach(async () => {
    answer = KOMPAS;
    calls = [];
    warnings.length = 0;
    await db.delete(kgsRates);
    await db.delete(settings).where(inArray(settings.key, KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, KEYS));
    await seedSearchCatalog(db, ids);
  });

  it('takes the rates of Kompas from a direction from Bishkek, records them and the change', async () => {
    await db.insert(settings).values({ key: 'business.kgsRates', value: { USD: 87.5, EUR: 100 } });

    expect(await updater().refresh(NOW)).toBe('updated');

    expect(calls).toEqual(['1:5']);
    expect(await stored()).toEqual({ USD: 87.5, EUR: 95.8 });
    expect(await rows()).toMatchObject([
      { currency: 'EUR', rate: 95.8, derived: false, source: 'kompas', fetchedAt: NOW },
      { currency: 'USD', rate: 87.5, derived: false, source: 'kompas', fetchedAt: NOW },
    ]);
    const history = await db
      .select()
      .from(settingsHistory)
      .where(eq(settingsHistory.key, 'business.kgsRates'));
    expect(history).toMatchObject([
      { oldValue: { USD: 87.5, EUR: 100 }, newValue: { USD: 87.5, EUR: 95.8 }, managerId: null },
    ]);
    const status = await updater().status(NOW);
    expect(status).toMatchObject({ fromKompas: true, stale: false });
    expect(status.currencies).toMatchObject([
      { currency: 'USD', rate: 87.5, source: 'kompas', refused: null },
      { currency: 'EUR', rate: 95.8, source: 'kompas', refused: null },
    ]);

    // Today's rates are there: the hourly job does not ask Kompas again.
    calls = [];
    expect(await updater().daily(new Date('2026-12-07T21:00:00Z'))).toEqual({
      outcome: 'unchanged',
    });
    expect(calls).toEqual([]);
  });

  it('keeps the rate in force and records the refusal when a value jumps more than 10 %', async () => {
    await db.insert(settings).values({ key: 'business.kgsRates', value: { USD: 87.5, EUR: 80 } });
    await db
      .insert(kgsRates)
      .values([
        {
          currency: 'EUR',
          rate: 80,
          source: 'kompas',
          fetchedAt: new Date('2026-12-06T18:05:00Z'),
        },
      ]);

    expect(await updater().refresh(NOW)).toBe('refused');

    expect(await stored()).toEqual({ USD: 87.5, EUR: 80 });
    expect(warnings).toContain('kgs rate of kompas refused: the rate in force stays');
    const status = await updater().status(NOW);
    expect(status.currencies[1]).toMatchObject({
      currency: 'EUR',
      rate: 80,
      refused: { rate: 95.8, kept: 80, at: NOW.toISOString() },
    });
  });

  it('refuses a rate that is not a number above zero', async () => {
    await db.insert(settings).values({ key: 'business.kgsRates', value: { USD: 87.5 } });
    answer = [{ from: 'USD', to: 'KGS', rate: 0 }];

    expect(await updater().refresh(NOW)).toBe('refused');
    expect(await stored()).toEqual({ USD: 87.5 });
  });

  it('changes nothing when Kompas does not answer or gives no som rate', async () => {
    await db.insert(settings).values({ key: 'business.kgsRates', value: { USD: 87.5, EUR: 100 } });
    answer = 'timeout';

    expect(await updater().refresh(NOW)).toBe('failed');
    // Every direction from Bishkek and Almaty tried (Osh is not), then given up.
    expect(calls).toEqual(['1:5', '1:6']);
    expect(await stored()).toEqual({ USD: 87.5, EUR: 100 });
    expect(await rows()).toEqual([]);

    answer = [{ from: 'USD', to: 'KZT', rate: 454 }];
    expect(await updater().refresh(NOW)).toBe('failed');
    expect(await stored()).toEqual({ USD: 87.5, EUR: 100 });
  });

  it('never touches the rates set by hand', async () => {
    await db.insert(settings).values([
      { key: 'business.kgsRates', value: { USD: 90 } },
      { key: 'business.kgsRatesFromKompas', value: false },
    ]);

    expect(await updater().refresh(NOW)).toBe('manual');
    expect(await updater().daily(NOW)).toEqual({ outcome: 'manual' });

    expect(calls).toEqual([]);
    expect(await stored()).toEqual({ USD: 90 });
    expect(await updater().status(NOW)).toMatchObject({ fromKompas: false, stale: false });
  });

  it('asks nothing of a Kompas switched off', async () => {
    expect(await updater(false).refresh(NOW)).toBe('no_supplier');
    expect(calls).toEqual([]);
  });

  it('says the rates are stale two days after the last one taken', async () => {
    await db
      .insert(kgsRates)
      .values([
        {
          currency: 'USD',
          rate: 87.5,
          source: 'manual',
          fetchedAt: new Date('2026-12-05T12:00:00Z'),
        },
      ]);

    expect(await updater().status(NOW)).toMatchObject({ fromKompas: true, stale: true });
  });
});
