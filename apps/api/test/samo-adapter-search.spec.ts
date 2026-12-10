import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type {
  SupplierOffer,
  SupplierOfferSnapshot,
  SupplierSearchQuery,
} from '../src/suppliers/travel-supplier.js';
import {
  type FakeSamoReply,
  FakeSamoServer,
  SAMO_FIXTURES_DIR,
} from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-search';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The one price of the fixture (the documentation's example). */
const PRICE = (
  JSON.parse(readFileSync(path.join(SAMO_FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8')) as {
    SearchTour_PRICES: { prices: Record<string, unknown>[] };
  }
).SearchTour_PRICES.prices[0]!;

const prices = (...list: Record<string, unknown>[]): FakeSamoReply => ({
  json: { SearchTour_PRICES: { prices: list } },
});

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 1,
  childrenAges: [],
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

const snapshotOf = (offer: SupplierOffer): SupplierOfferSnapshot => ({
  externalId: offer.externalId,
  price: offer.price,
  currency: offer.currency,
  request: offer.request,
});

describe('SamoAdapter: search and recheck', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  const adapterWith = (token: string) =>
    new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(token) },
        logger: silent,
      }),
    );

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  beforeEach(() => {
    // A new adapter per test: it keeps the currency of each direction it has asked for.
    adapter = adapterWith(TOKEN);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('declares search and recheck', () => {
    expect([...adapter.capabilities]).toEqual([
      'reference',
      'hotels',
      'search',
      'recheck',
      'hotelDetails',
      'hotelVariants',
      'calendar',
      'hotelSearch',
      'offerContents',
      // The price of a draft of a claim (stage 10, part 41).
      'bookingCalc',
    ]);
  });

  it('passes on the rows left out and a searchKey of the answer (stage 10, part 83)', async () => {
    fake.reply('SearchTour_PRICES', {
      json: {
        SearchTour_PRICES: {
          prices: [PRICE, { ...PRICE, hotelKey: 'x' }],
          searchKey: 'CAT_1$42#dynamic_7',
          pager: { current: 1, total: 3 },
        },
      },
    });

    const listing = await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 1, dynamic: true, pages: { current: 1, total: 3 } });
    expect(listing.items).toHaveLength(1);
    expect(listing.unread).toEqual([
      expect.objectContaining({
        field: 'hotelKey',
        text: expect.objectContaining({ hotel: 'Adora Golf Resort' }) as object,
      }),
    ]);
  });

  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
    const listing = await adapter.searchOffers(QUERY, 1);
    await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 0, problems: [] });
    expect(listing.items).toHaveLength(1);
    expect(listing.items[0]).toMatchObject({
      hotelName: 'Adora Golf Resort',
      price: 601,
      currency: 'USD',
      request: { departureId: '2', countryId: '6', currencyId: '1', hotelId: '16531' },
    });
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_PRICES',
    ]);
    expect(fake.requests[0]!.params).toMatchObject({ TOWNFROMINC: '2', STATEINC: '6' });
    expect(fake.requests[1]!.params).toEqual({
      samo_action: 'api',
      version: '1.0',
      type: 'json',
      action: 'SearchTour_PRICES',
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '10',
      ADULT: '1',
      CHILD: '0',
      // The currency the fixture marks `selected`: the operator's search form shows prices in it.
      CURRENCY: '1',
      FREIGHT: '1',
      FILTER: '1',
      MOMENT_CONFIRM: '0',
      WITHOUT_PROMO: '0',
      CHILD_IN_BED: '0',
      COMFORTABLE_SEATS: '0',
      DYN_SEPARATE: '0',
      PARTITION_PRICE: '32',
      SORT: 'ASC',
      PRICEPAGE: '1',
    });
  });

  it('asks once for the currency of a direction that windows of one search need at the same time', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 100 });

    const listings = await Promise.all([
      adapter.searchOffers(QUERY, 1),
      adapter.searchOffers({ ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } }, 1),
    ]);

    expect(listings.map((listing) => listing.items.length)).toEqual([1, 1]);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_PRICES',
    ]);
  });

  it('still gives the currency to a search that waits for it when the one that asked first gives up', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 200 });
    const first = new AbortController();
    const reason = new Error('the first search gave up');
    const firstSearch = adapter.searchOffers(QUERY, 1, { signal: first.signal });
    const secondSearch = adapter.searchOffers(
      { ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } },
      1,
      { signal: new AbortController().signal },
    );
    setTimeout(() => first.abort(reason), 50);

    await expect(firstSearch).rejects.toBe(reason);
    expect((await secondSearch).items).toHaveLength(1);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it('lets a search that waits for the currency give up at once, without waiting for the request', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 1_000 });
    const firstSearch = adapter.searchOffers(QUERY, 1);
    const waiting = new AbortController();
    const reason = new Error('the waiting search gave up');
    const waitingSearch = adapter.searchOffers(
      { ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } },
      1,
      { signal: waiting.signal },
    );
    setTimeout(() => waiting.abort(reason), 50);
    const started = performance.now();

    await expect(waitingSearch).rejects.toBe(reason);
    expect(performance.now() - started).toBeLessThan(500);
    expect((await firstSearch).items).toHaveLength(1);
  });

  it('asks nothing for a caller that has already given up, and leaves no rejection unhandled', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable' });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const reason = new Error('given up before asking');
      const signal = AbortSignal.abort(reason);

      await expect(adapter.searchOffers(QUERY, 1, { signal })).rejects.toBe(reason);
      await expect(
        adapter.recheckOffer(
          { externalId: '0x1', price: 1, currency: 'USD', request: {} },
          { signal },
        ),
      ).rejects.toBe(reason);
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(fake.requests).toEqual([]);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('leaves no rejection unhandled when every caller of a failing currency lookup gave up', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable', delayMs: 150 });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const controller = new AbortController();
      const reason = new Error('gave up while the lookup ran');
      const search = adapter.searchOffers(QUERY, 1, { signal: controller.signal });
      setTimeout(() => controller.abort(reason), 30);

      await expect(search).rejects.toBe(reason);
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_CURRENCIES']);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('asks for the currency again for another direction', async () => {
    await adapter.searchOffers(QUERY, 1);
    await adapter.searchOffers({ ...QUERY, countryId: '1867' }, 1);

    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it('takes the first currency when none is selected', async () => {
    fake.reply('SearchTour_CURRENCIES', {
      json: {
        SearchTour_CURRENCIES: [
          { id: '3', name: 'euro', selected: '0' },
          { id: '2', name: 'dollar', selected: '' },
        ],
      },
    });

    await adapter.searchOffers(QUERY, 1);

    expect(fake.requests[1]!.params['CURRENCY']).toBe('3');
  });

  it.each([
    [
      'its alias',
      [
        { id: 1, alias: 'KZT', currencyISO: 'KZT', selected: 1 },
        { id: 2, alias: 'USD', currencyISO: 'USD', selected: 0 },
      ],
      '2',
    ],
    [
      'its ISO code alone, in any case',
      [
        { id: '3', currencyISO: 'EUR', selected: '1' },
        { id: '5', currencyISO: 'usd', selected: '' },
      ],
      '5',
    ],
  ])(
    'asks in US dollars when the direction lists them by %s, whatever its form selects',
    async (_case, currencies, id) => {
      fake.reply('SearchTour_CURRENCIES', { json: { SearchTour_CURRENCIES: currencies } });

      await adapter.searchOffers(QUERY, 1);

      expect(fake.requests[1]!.params['CURRENCY']).toBe(id);
    },
  );

  it.each([
    ['an empty list', { json: { SearchTour_CURRENCIES: [] } }],
    ['no results', { samoError: 2 }],
  ])(
    'finds no offers, without asking for prices, where the direction has %s of currencies',
    async (_case, reply: FakeSamoReply) => {
      fake.reply('SearchTour_CURRENCIES', reply);

      expect(await adapter.searchOffers(QUERY, 1)).toEqual({ items: [], skipped: 0, problems: [] });
      expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_CURRENCIES']);
    },
  );

  it('asks for the currency again when asking for it failed', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable' });
    const error = await supplierError(adapter.searchOffers(QUERY, 1));
    fake.reset();

    await adapter.searchOffers(QUERY, 1);

    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_CURRENCIES' });
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it.each([101, 102, 105])(
    'fails with narrow_range when the supplier says the range is too wide (%i)',
    async (samoCode) => {
      fake.reply('SearchTour_PRICES', { samoError: samoCode, message: 'уменьшите интервал' });

      const error = await supplierError(adapter.searchOffers(QUERY, 1));

      expect(error).toMatchObject({ code: 'narrow_range', samoCode, action: 'SearchTour_PRICES' });
    },
  );

  it.each([2, 2101])('finds no offers when the supplier has none (%i)', async (samoCode) => {
    fake.reply('SearchTour_PRICES', { samoError: samoCode, message: 'цен не найдено' });

    expect(await adapter.searchOffers(QUERY, 1)).toEqual({ items: [], skipped: 0, problems: [] });
  });

  it('passes a refused token on as auth', async () => {
    const error = await supplierError(adapterWith('fake-other-token').searchOffers(QUERY, 1));

    expect(error).toMatchObject({ code: 'auth', httpStatus: 403 });
  });

  it.each([
    ['a resort', { resortIds: ['5', 'Kemer'] }],
    ['a meal group', { mealIds: ['1;2'] }],
    ['a category group', { starGroupIds: [''] }],
    ['a departure city', { departureId: 'Bishkek' }],
  ])(
    'refuses %s that is not a SAMO id before any request',
    async (_case, change: Partial<SupplierSearchQuery>) => {
      const error = await supplierError(adapter.searchOffers({ ...QUERY, ...change }, 1));

      expect(error.code).toBe('bad_request');
      expect(fake.requests).toEqual([]);
    },
  );

  it('refuses a page before the first', async () => {
    const error = await supplierError(adapter.searchOffers(QUERY, 0));

    expect(error.code).toBe('bad_request');
    expect(fake.requests).toEqual([]);
  });

  describe('recheck', () => {
    let found: SupplierOffer;

    beforeEach(async () => {
      found = (await adapter.searchOffers({ ...QUERY, childrenAges: [5] }, 1)).items[0]!;
      fake.reset();
    });

    it('finds the offer at the same price, asking for its own date, nights, hotel and party', async () => {
      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toEqual({ status: 'same', offer: found });
      expect(fake.requests).toHaveLength(1);
      expect(fake.requests[0]!.params).toMatchObject({
        action: 'SearchTour_PRICES',
        CHECKIN_BEG: '20140215',
        CHECKIN_END: '20140215',
        NIGHTS_FROM: '13',
        NIGHTS_TILL: '13',
        ADULT: '1',
        CHILD: '1',
        AGES: '5',
        CURRENCY: '1',
        HOTELS: '16531',
        PARTITION_PRICE: '63',
      });
    });

    it('lists every variant of the hotel for the same date, nights and party (stage 6, part 5e)', async () => {
      fake.reply(
        'SearchTour_PRICES',
        prices(
          { ...PRICE, id: '0xsea', room: 'SEA VIEW BUNGALOW', roomKey: '2', price: '2355' },
          { ...PRICE, id: '0xgarden', price: '2296' },
        ),
      );

      const { items, skipped } = await adapter.listHotelVariants(snapshotOf(found));

      expect(adapter.capabilities.has('hotelVariants')).toBe(true);
      expect(skipped).toBe(0);
      expect(items.map((offer) => [offer.externalId, offer.room, offer.price])).toEqual([
        ['0xsea', 'SEA VIEW BUNGALOW', 2355],
        ['0xgarden', found.room, 2296],
      ]);
      expect(fake.requests).toHaveLength(1);
      expect(fake.requests[0]!.params).toMatchObject({
        action: 'SearchTour_PRICES',
        CHECKIN_BEG: '20140215',
        CHECKIN_END: '20140215',
        NIGHTS_FROM: '13',
        NIGHTS_TILL: '13',
        ADULT: '1',
        CHILD: '1',
        AGES: '5',
        HOTELS: '16531',
        PARTITION_PRICE: '63',
      });
    });

    it('reports a new price', async () => {
      fake.reply('SearchTour_PRICES', prices({ ...PRICE, price: '650.5' }));

      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toMatchObject({ status: 'changed', offer: { price: 650.5 } });
    });

    it('compares a price of more than two decimals as the stored one, to the cent, half up', async () => {
      // The search stored 1.005 as 1.01 (half up); 1.005 × 100 is 100.49999… as a float.
      fake.reply('SearchTour_PRICES', prices({ ...PRICE, price: '1.005' }));

      const result = await adapter.recheckOffer({ ...snapshotOf(found), price: 1.01 });

      expect(result).toMatchObject({ status: 'same', offer: { price: 1.005 } });
    });

    it('finds the offer by its keys when the supplier gave it another id', async () => {
      fake.reply(
        'SearchTour_PRICES',
        prices(
          { ...PRICE, id: '0xnew', mealKey: '116', price: '500' },
          { ...PRICE, id: '0xsame', price: '601' },
        ),
      );

      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toMatchObject({ status: 'same', offer: { externalId: '0xsame' } });
    });

    it.each([
      ['the supplier has no prices', { samoError: 2 }],
      ['the offer is not among the prices', prices({ ...PRICE, id: '0xother', roomKey: '9' })],
      ['the hotel stopped selling it', prices({ ...PRICE, stopSale: '1' })],
      [
        'the flight back has no seats',
        prices({ ...PRICE, freights: { econom: { in: 'Y', out: 'N' } } }),
      ],
      ['the hotel has no rooms', prices({ ...PRICE, hotelAvailability: 'YNYY' })],
    ])('is unavailable when %s', async (_case, reply: FakeSamoReply) => {
      fake.reply('SearchTour_PRICES', reply);

      expect(await adapter.recheckOffer(snapshotOf(found))).toEqual({ status: 'unavailable' });
    });

    it('passes a failure of the supplier on', async () => {
      fake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

      const error = await supplierError(adapter.recheckOffer(snapshotOf(found)));

      expect(error.code).toBe('unavailable');
    });

    it('refuses, without a request, an offer that a SAMO search did not find', async () => {
      const error = await supplierError(
        adapter.recheckOffer({ ...snapshotOf(found), request: { hotel: 'Adora' } }),
      );

      expect(error.code).toBe('bad_request');
      expect(fake.requests).toEqual([]);
    });
  });
});
