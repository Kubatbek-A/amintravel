import { randomBytes } from 'node:crypto';
import {
  type Budget,
  BudgetCurrenciesResponseSchema,
  type KgsRates,
  type SearchQuery,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { offers, searches, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { OfferStudy } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { queryHash } from '../src/search/search-plan.js';
import { budgetCurrenciesOf } from '../src/search/search-results.js';
import { SearchStore } from '../src/search/search-store.js';
import { type SearchLogger, SearchService } from '../src/search/search.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { daysFromToday } from './support/search-catalog.js';

const runId = randomBytes(3).toString('hex');
const quiet: SearchLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/**
 * Whether the results say which som rates kept their budget from applying (stage 4, part 7). The
 * searches are stored as a search would store them and come back from the cache: no supplier is
 * asked, and the rates are the test's own, never the shared settings.
 */
describe('a budget the results could not apply', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let kompasId: string;
  let manager: SignedInManager;
  const searchIds: string[] = [];

  const queryOf = (budget: Budget | undefined, n: number): SearchQuery => ({
    departure: 'Бишкек',
    country: `Бюджет ${runId} ${n}`,
    resorts: [],
    checkIn: { from: daysFromToday(30), to: daysFromToday(32) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...(budget === undefined ? {} : { budget }),
  });

  /** A complete search of `query` stored a moment ago, with offers in `currencies`. */
  const stored = async (
    query: SearchQuery,
    currencies: { currency: string; rate: number | null }[],
  ) => {
    const [search] = await db
      .insert(searches)
      .values({
        query,
        queryHash: queryHash(query),
        partial: false,
        resultCount: currencies.length,
        supplierResults: [],
        durationMs: 10,
      })
      .returning({ id: searches.id });
    searchIds.push(search!.id);
    if (currencies.length === 0) return;
    await db.insert(offers).values(
      currencies.map(({ currency, rate }, index) => ({
        searchId: search!.id,
        rank: index + 1,
        supplierId: kompasId,
        externalOfferId: `0x${index}`,
        request: {},
        hotelExternalId: '1',
        hotelName: `Hotel ${index + 1}`,
        resortExternalId: '2',
        resortName: 'Шарджа',
        room: 'STD',
        meal: 'RO',
        checkIn: daysFromToday(30),
        nights: 7,
        adults: 2,
        price: 1_524.2,
        currency,
        priceKgs: rate === null ? null : Math.round(1_524.2 * rate * 100) / 100,
        fxRate: rate,
        hotelAvailability: 'yes' as const,
        flightThere: 'yes' as const,
        flightBack: 'yes' as const,
        raw: {},
      })),
    );
  };

  /** The search with the cache on and `rates` for som rates. */
  const search = (query: SearchQuery, rates: KgsRates) => {
    const settings = {
      get: (key: string) =>
        Promise.resolve(
          key === 'business.kgsRates' ? rates : key === 'search.cacheMinutes' ? 5 : 0,
        ),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      settings,
      quiet,
      1_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      app.get(OfferStudy),
    ).search(query);
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    searchIds.length = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  it('says a budget in som was not applied to tours in dollars when the dollar has no rate', async () => {
    const query = queryOf({ max: 100_000, currency: 'KGS' }, 1);
    await stored(query, [
      { currency: 'USD', rate: null },
      { currency: 'USD', rate: null },
    ]);

    const found = await search(query, {});

    expect(found).toMatchObject({ kind: 'results', cached: true, budgetMissingRates: ['USD'] });
  });

  it('names the currency of the budget when it has no rate, and every currency of the offers without one', async () => {
    const euros = queryOf({ max: 1_000, currency: 'EUR' }, 2);
    await stored(euros, [{ currency: 'USD', rate: 87.45 }]);
    const mixed = queryOf({ max: 100_000, currency: 'KGS' }, 3);
    await stored(mixed, [
      { currency: 'USD', rate: 87.45 },
      { currency: 'KZT', rate: null },
      { currency: 'EUR', rate: null },
    ]);

    expect(await search(euros, { USD: 87.45 })).toMatchObject({ budgetMissingRates: ['EUR'] });
    expect(await search(mixed, { USD: 87.45 })).toMatchObject({
      budgetMissingRates: ['EUR', 'KZT'],
    });
  });

  it('says nothing when the budget applied to every offer, or there is no budget', async () => {
    const dollars = queryOf({ max: 2_000, currency: 'USD' }, 4);
    await stored(dollars, [{ currency: 'USD', rate: null }]);
    const rated = queryOf({ max: 200_000, currency: 'KGS' }, 5);
    await stored(rated, [{ currency: 'USD', rate: 87.45 }]);
    const none = queryOf(undefined, 6);
    await stored(none, [{ currency: 'USD', rate: null }]);

    for (const [query, rates] of [
      [dollars, {}],
      [rated, { USD: 87.45 }],
      [none, {}],
    ] as const) {
      const found = await search(query, rates);
      expect(found.kind).toBe('results');
      expect(found).not.toHaveProperty('budgetMissingRates');
    }
  });

  it('gives any manager the currencies a budget applies in now; nobody without a session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/search/budget-currencies',
      headers: { cookie: manager.cookie },
    });
    const anonymous = await app.inject({ method: 'GET', url: '/api/search/budget-currencies' });

    expect(res.statusCode).toBe(200);
    const body = BudgetCurrenciesResponseSchema.parse(res.json());
    expect(body).toEqual({
      currencies: budgetCurrenciesOf(await app.get(SettingsService).get('business.kgsRates')),
    });
    expect(body.currencies.slice(0, 2)).toEqual(['KGS', 'USD']);
    expect(anonymous.statusCode).toBe(401);
  });
});
