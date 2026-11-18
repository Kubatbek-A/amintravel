import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { PricesAnswerSchema } from '../src/suppliers/samo/samo-prices.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierSearchQuery } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

/*
 * The live answers of Kompas (`fixtures/samo/kompas`, see the README of `fixtures/samo`) as the
 * transport and the adapter read them: what SAMO really sends, not what its documentation shows.
 */

const TOKEN = 'fake-samo-token-live';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The search of the live price sample: Bishkek to the Emirates, a week of dates, 7 nights. */
const QUERY: SupplierSearchQuery = {
  departureId: '912',
  countryId: '23',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-10-15', to: '2026-10-21' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
};

/** A price row of a live sample, as the server sent it. */
type LivePrice = Record<string, unknown>;

/** A live sample of the Kompas folder, as the server sent it. */
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(KOMPAS_FIXTURES_DIR, file), 'utf8')) as unknown;

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

describe('the live answers of Kompas', () => {
  let fake: FakeSamoServer;
  let transport: SamoTransport;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  beforeEach(() => {
    transport = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: silent,
    });
    adapter = new SamoAdapter(transport);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('come from the Kompas folder: a plain list under the method name, numbers as numbers', async () => {
    const towns = await transport.call('SearchTour_TOWNFROMS', z.array(z.unknown()));

    expect(towns).toHaveLength(4);
    expect(towns[0]).toMatchObject({ id: 538, name: 'Вена', nameAlt: 'VIENNA', selected: 0 });
  });

  it('every directory sample is read without leaving a row out', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures.map((one) => one.externalId)).toEqual(['538', '1512', '912', '2116']);
    expect(countries.map((one) => one.externalId)).toEqual(['61', '23', '17']);
    expect(resorts).toMatchObject({ skipped: 0, problems: [] });
    expect(resorts.items.map((one) => one.externalId)).toEqual(['95', '29', '1927', '1983']);
    expect(meals).toMatchObject({ skipped: 0, problems: [] });
    expect(meals.items).toHaveLength(6);
    expect(hotels).toMatchObject({ skipped: 0, problems: [] });
    // Two hotels have a place on the map; the other two send `""` for both coordinates.
    expect(hotels.items.map((one) => [one.externalId, one.latitude, one.longitude])).toEqual([
      ['37991', 7.8901, 98.2971],
      ['41949', 7.894899, 98.298869],
      ['45818', undefined, undefined],
      ['43932', undefined, undefined],
    ]);
  });

  it('reads the region of each town: the direction of the AI’s search (stage 10, part 3)', async () => {
    const resorts = await adapter.listResorts('912', '17');

    expect(resorts.items.map(({ name, region }) => [name, region])).toEqual([
      ['Алания', { externalId: '46', name: 'Алания', latinName: 'Alanya' }],
      ['Анталия', { externalId: '33', name: 'Анталия', latinName: 'Antalya' }],
      ['Демре', { externalId: '33', name: 'Анталия', latinName: 'Antalya' }],
      ['Кунду', { externalId: '33', name: 'Анталия', latinName: 'Antalya' }],
    ]);
  });

  it('names in Russian, with the Latin name only where the supplier has a different one', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures).toEqual([
      { externalId: '538', name: 'Вена', latinName: 'VIENNA' },
      { externalId: '1512', name: 'Гянджа' },
      { externalId: '912', name: 'Бишкек', latinName: 'BISHKEK' },
      { externalId: '2116', name: 'Ош', latinName: 'Osh' },
    ]);
    expect(countries).toEqual([
      { externalId: '61', name: 'Азербайджан', latinName: 'Azerbaijan' },
      { externalId: '23', name: 'ОАЭ', latinName: 'UAE' },
      { externalId: '17', name: 'Турция', latinName: 'Turkey' },
    ]);
    expect(resorts.items.map(({ name, latinName }) => [name, latinName])).toEqual([
      ['Алания', 'Alanya'],
      ['Анталия', 'ANTALYA'],
      ['Демре', 'Demre'],
      ['Кунду', 'Kundu'],
    ]);
    expect(meals.items.map((meal) => meal.name)).toEqual([
      'AI',
      'BB',
      'FB',
      'HB',
      'ROOM ONLY',
      'UAI',
    ]);
    expect(meals.items.every((meal) => meal.latinName === undefined)).toBe(true);
    expect(hotels.items[0]).toEqual({
      externalId: '37991',
      countryExternalId: '28',
      resortExternalId: '1317',
      name: 'AMATA PATONG',
      stars: '4*',
      starKey: '4',
      starGroupKeys: ['10002'],
      latitude: 7.8901,
      longitude: 98.2971,
    });
  });

  it('a range too wide is SAMO error 101 inside an answer of HTTP 200', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.error-101.json') });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: 101, httpStatus: 200 });
  });

  it('a route the supplier does not sell is SAMO error 5000033 with HTTP 422: nothing found', async () => {
    fake.reply('SearchTour_PRICES', {
      status: 422,
      json: sample('SearchTour_PRICES.error-5000033.json'),
    });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033, httpStatus: 422 });
    expect(error.detail).toBe('Search is unavailable for this route');
  });

  it('a page of prices: its offers and how many pages the search has', async () => {
    const listing = await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 0, problems: [], pages: { current: 1, total: 6 } });
    // In dollars (id 2), though the operator's form selects tenge (id 1).
    expect(fake.requests.map((request) => [request.action, request.params['CURRENCY']])).toEqual([
      ['SearchTour_CURRENCIES', undefined],
      ['SearchTour_PRICES', '2'],
    ]);
    expect(listing.items.map((offer) => [offer.hotelName, offer.price, offer.currency])).toEqual([
      ['Red Castle Hotel*', 1524.2, 'USD'],
      ['Royal Tulip Hotel Dubai', 1548.65, 'USD'],
      ['La Quinta By Wyndham Dubai Jumeirah', 1551.1, 'USD'],
    ]);
  });

  it('a recheck finds the offer of the search by its keys: the id comes back changed', async () => {
    const [offer] = (await adapter.searchOffers(QUERY, 1)).items;
    const recheck = sample('SearchTour_PRICES.recheck.json') as {
      SearchTour_PRICES: { prices: { id: string; meal: string }[] };
    };
    fake.reply('SearchTour_PRICES', { json: recheck });

    const result = await adapter.recheckOffer({
      externalId: offer!.externalId,
      price: offer!.price,
      currency: offer!.currency,
      request: offer!.request,
    });

    const [same] = recheck.SearchTour_PRICES.prices;
    expect(same!.id).not.toBe(offer!.externalId);
    expect(result).toMatchObject({
      status: 'same',
      offer: { externalId: same!.id, price: 1524.2, currency: 'USD', meal: 'ROOM ONLY' },
    });
    expect(fake.requests.at(-1)!.params).toMatchObject({
      CHECKIN_BEG: '20261016',
      CHECKIN_END: '20261016',
      NIGHTS_FROM: '7',
      HOTELS: '33820',
      CURRENCY: '2',
      PARTITION_PRICE: '63',
    });
  });

  it.each([
    // The second live row: the same hotel, room, placement, tour and program, another meal.
    ['only its meal', (rows: LivePrice[]) => [rows[1]!]],
    ['only its room', (rows: LivePrice[]) => [{ ...rows[0]!, roomKey: 84 }]],
    [
      // Seat availability is state, not identity: the same offer without seats is unsellable.
      'no seats on the flight back',
      (rows: LivePrice[]) => [
        { ...rows[0]!, freights: { econom: { in: 'Y', class: '', out: 'N' } } },
      ],
    ],
  ])(
    'a recheck whose answer differs from the offer in %s finds it unavailable',
    async (_case, rowsOf) => {
      const [offer] = (await adapter.searchOffers(QUERY, 1)).items;
      const recheck = sample('SearchTour_PRICES.recheck.json') as {
        SearchTour_PRICES: { prices: LivePrice[] };
      };
      fake.reply('SearchTour_PRICES', {
        json: {
          SearchTour_PRICES: {
            ...recheck.SearchTour_PRICES,
            prices: rowsOf(recheck.SearchTour_PRICES.prices),
          },
        },
      });

      const result = await adapter.recheckOffer({
        externalId: offer!.externalId,
        price: offer!.price,
        currency: offer!.currency,
        request: offer!.request,
      });

      expect(result).toEqual({ status: 'unavailable' });
    },
  );

  it('a recheck whose flight back has fewer seats is still the offer, with the new availability', async () => {
    const [offer] = (await adapter.searchOffers(QUERY, 1)).items;
    const recheck = sample('SearchTour_PRICES.recheck.json') as {
      SearchTour_PRICES: { prices: LivePrice[] };
    };
    const [row] = recheck.SearchTour_PRICES.prices;
    fake.reply('SearchTour_PRICES', {
      json: {
        SearchTour_PRICES: {
          ...recheck.SearchTour_PRICES,
          prices: [{ ...row!, freights: { econom: { in: 'Y', class: '', out: 'F' } } }],
        },
      },
    });

    const result = await adapter.recheckOffer({
      externalId: offer!.externalId,
      price: offer!.price,
      currency: offer!.currency,
      request: offer!.request,
    });

    expect(['same', 'changed']).toContain(result.status);
    expect(result).toMatchObject({ offer: { flightThere: 'yes', flightBack: 'few' } });
  });

  it('the page after the last one is an answer without prices, not an error', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.beyond-last-page.json') });

    expect(await transport.call('SearchTour_PRICES', PricesAnswerSchema)).toEqual([]);
    expect(await adapter.searchOffers(QUERY, 7)).toEqual({ items: [], skipped: 0, problems: [] });
  });
});
