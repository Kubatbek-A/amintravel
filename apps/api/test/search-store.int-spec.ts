import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import { offers, searches, suppliers } from '../src/db/schema.js';
import type { OfferCharges } from '../src/search/offer-charges.js';
import {
  type OfferRecord,
  SEARCH_WRITE_BATCH,
  SearchStore,
  toOfferSummary,
} from '../src/search/search-store.js';

const runId = randomBytes(3).toString('hex');
let counter = 0;
/** Hashes of this file only, so the reuse of a search never finds one of another file. */
const freshHash = (): string => `test-search-store-${runId}-${(counter += 1)}`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [5],
  meals: [],
  stars: [],
};

/** Rejections are the subject here: returns what a call threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('SearchStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: SearchStore;
  let kompasId: string;

  const offer = (supplierId: string, index: number, fields: Partial<OfferRecord> = {}) =>
    ({
      supplierId,
      externalOfferId: `0x${index.toString(16).padStart(8, '0')}`,
      request: { hotelId: String(16_000 + index) },
      hotelExternalId: String(16_000 + index),
      hotelName: `Hotel ${index}`,
      resortExternalId: '5',
      resortName: 'Antalya',
      stars: 5,
      category: '*****',
      room: 'STD ROOM',
      meal: 'UAI',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      price: 1000 + index,
      currency: 'USD',
      priceKgs: (1000 + index) * 87.5,
      fxRate: 87.5,
      hotelAvailability: 'yes',
      flightThere: 'few',
      flightBack: 'request',
      instantConfirmation: null,
      raw: { tour: 'Antalya for online' },
      ...fields,
    }) satisfies OfferRecord;

  const save = (fields: { queryHash?: string; partial?: boolean; offers?: OfferRecord[] } = {}) =>
    store.save({
      query: QUERY,
      queryHash: fields.queryHash ?? freshHash(),
      partial: fields.partial ?? false,
      supplierResults: [],
      durationMs: 1234,
      offers: fields.offers ?? [offer(kompasId, 1), offer(kompasId, 2)],
    });

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new SearchStore(db, pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterAll(async () => {
    await db
      .delete(searches)
      .where(sql`${searches.queryHash} LIKE ${`test-search-store-${runId}-%`}`);
    await pool.end();
  });

  it('stores a search with its offers in the order given, and reads a page back', async () => {
    const search = await save({ offers: [offer(kompasId, 2), offer(kompasId, 1)] });

    expect(search).toMatchObject({
      query: QUERY,
      partial: false,
      resultCount: 2,
      supplierResults: [],
      durationMs: 1234,
      managerId: null,
    });
    const page = await store.page(search.id, 1, 10);
    expect(page.map((row) => [row.rank, row.hotelName])).toEqual([
      [1, 'Hotel 2'],
      [2, 'Hotel 1'],
    ]);
    expect(toOfferSummary(page[0]!)).toEqual({
      id: page[0]!.id,
      supplier: 'kompas',
      hotel: 'Hotel 2',
      resort: 'Antalya',
      stars: 5,
      category: '*****',
      room: 'STD ROOM',
      meal: 'UAI',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      price: 1002,
      currency: 'USD',
      priceKgs: 87675,
      kgsRate: 87.5,
      hotelAvailability: 'yes',
      flightThere: 'few',
      flightBack: 'request',
      instantConfirmation: null,
      hotelLink: null,
      tourLink: null,
    });
    expect(await store.findSearch(search.id)).toEqual(search);
  });

  it('writes a search of more offers than one statement takes, and pages through them', async () => {
    const many = Array.from({ length: SEARCH_WRITE_BATCH + 5 }, (_, index) =>
      offer(kompasId, index),
    );

    const search = await save({ offers: many });

    expect(search.resultCount).toBe(SEARCH_WRITE_BATCH + 5);
    const last = await store.page(search.id, 21, 50);
    expect(last.map((row) => row.rank)).toEqual([1001, 1002, 1003, 1004, 1005]);
    expect(last[4]!.hotelName).toBe(`Hotel ${SEARCH_WRITE_BATCH + 4}`);
    expect(await store.page(search.id, 22, 50)).toEqual([]);
  });

  it('keeps prices to the cent and the som price with its rate', async () => {
    const search = await save({
      offers: [offer(kompasId, 1, { price: 2753.72, priceKgs: 240950.5, fxRate: 87.5001 })],
    });

    const [row] = await store.page(search.id, 1, 1);

    expect(row).toMatchObject({ price: 2753.72, priceKgs: 240950.5, fxRate: 87.5001 });
  });

  it('keeps the som price of the largest price at the largest rate', async () => {
    // The largest price a supplier's answer is read with, at KGS_RATE_MAX som to its unit.
    const extreme = { price: 9_999_999_999.99, priceKgs: 99_999_999_999_900, fxRate: 10_000 };
    const search = await save({ offers: [offer(kompasId, 1, extreme)] });

    const [row] = await store.page(search.id, 1, 1);

    expect(row).toMatchObject(extreme);
  });

  it.each([
    ['a page below 1', 0, 10],
    ['a size below 1', 1, 0],
  ])('refuses %s', async (_name, page, size) => {
    await expect(store.page('00000000-0000-7000-8000-000000000000', page, size)).rejects.toThrow(
      RangeError,
    );
  });

  it('finds the latest complete search of a request made within the time given', async () => {
    const queryHash = freshHash();
    const older = await save({ queryHash });
    const latest = await save({ queryHash });
    await save({ queryHash, partial: true });

    expect((await store.findReusable(queryHash, 60_000))?.id).toBe(latest.id);
    expect(older.id).not.toBe(latest.id);
    expect(await store.findReusable(freshHash(), 60_000)).toBeUndefined();
  });

  it('does not reuse a search older than the time given, nor a partial one', async () => {
    const queryHash = freshHash();
    const old = await save({ queryHash });
    await db
      .update(searches)
      .set({ createdAt: sql`now() - interval '6 minutes'` })
      .where(eq(searches.id, old.id));
    const partialHash = freshHash();
    await save({ queryHash: partialHash, partial: true });

    expect(await store.findReusable(queryHash, 5 * 60_000)).toBeUndefined();
    expect((await store.findReusable(queryHash, 10 * 60_000))?.id).toBe(old.id);
    expect(await store.findReusable(partialHash, 60_000)).toBeUndefined();
  });

  it('finds an offer by its id with its supplier, and nothing for an unknown id', async () => {
    const search = await save();
    const [first] = await store.page(search.id, 1, 1);

    expect(await store.findOffer(first!.id)).toEqual(first);
    expect(first).toMatchObject({ supplierCode: 'kompas', searchId: search.id, rank: 1 });
    expect(await store.findOffer('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeUndefined();
    expect(await store.findSearch('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeUndefined();
  });

  it('keeps the charges of an offer in its raw, the rest as it was; an offer gone — nothing (stage 10, part 41)', async () => {
    const search = await save();
    const [first] = await store.page(search.id, 1, 1);
    const charges: OfferCharges = {
      status: 'none',
      complete: true,
      tour: 1001,
      currency: 'USD',
      total: 1001,
      required: [],
      otherCurrency: [],
      optional: [],
      dinner: null,
    };

    await store.keepCharges(
      new Map([
        [first!.id, charges],
        ['0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', charges],
      ]),
    );

    expect((await store.findOffer(first!.id))?.raw).toEqual({
      tour: 'Antalya for online',
      aminCharges: charges,
    });
  });

  it('does not replace charges of every room by those of some of them', async () => {
    const search = await save();
    const [first] = await store.page(search.id, 1, 1);
    const whole: OfferCharges = {
      status: 'none',
      complete: true,
      tour: 1001,
      currency: 'USD',
      total: 1001,
      required: [],
      otherCurrency: [],
      optional: [],
      dinner: null,
    };
    const part: OfferCharges = { ...whole, status: 'unknown', complete: false };

    await store.keepCharges(new Map([[first!.id, part]]));
    expect((await store.findOffer(first!.id))?.raw).toMatchObject({ aminCharges: part });
    await store.keepCharges(new Map([[first!.id, whole]]));
    await store.keepCharges(new Map([[first!.id, part]]));
    expect((await store.findOffer(first!.id))?.raw).toMatchObject({ aminCharges: whole });
  });

  it('stores nothing of a search when one of its offers is refused', async () => {
    const queryHash = freshHash();

    const error = await rejection(
      save({ queryHash, offers: [offer(kompasId, 1), offer(kompasId, 2, { price: -1 })] }),
    );

    expect(findPgError(error)?.constraint).toBe('offers_price_check');
    expect(await db.select().from(searches).where(eq(searches.queryHash, queryHash))).toEqual([]);
  });

  it.each([
    ['a som price without its rate', { fxRate: null }, 'offers_kgs_check'],
    ['an availability it does not know', { flightBack: 'maybe' }, 'offers_flight_back_check'],
    ['six stars', { stars: 6 }, 'offers_stars_check'],
  ])('refuses an offer with %s', async (_case, fields, constraint) => {
    const error = await rejection(
      save({ offers: [offer(kompasId, 1, fields as Partial<OfferRecord>)] }),
    );

    expect(findPgError(error)).toMatchObject({ code: PgErrorCode.checkViolation, constraint });
  });

  it('removes the offers of a search with it', async () => {
    const search = await save();

    await db.delete(searches).where(eq(searches.id, search.id));

    expect(
      await db
        .select()
        .from(offers)
        .where(inArray(offers.searchId, [search.id])),
    ).toEqual([]);
  });
});
