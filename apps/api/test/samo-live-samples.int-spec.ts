import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { PricesAnswerSchema } from '../src/suppliers/samo/samo-prices.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

/*
 * The live answers of Kompas (`fixtures/samo/kompas`, see the README of `fixtures/samo`) as the
 * transport and the adapter read them: what SAMO really sends, not what its documentation shows.
 */

const TOKEN = 'fake-samo-token-live';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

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

  it('the page after the last one is an answer without prices, not an error', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.beyond-last-page.json') });

    expect(await transport.call('SearchTour_PRICES', PricesAnswerSchema)).toEqual([]);
  });
});
