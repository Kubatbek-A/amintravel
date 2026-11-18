import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SAMO_HOTELS_TIMEOUT_MS, SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-reference';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The SupplierError a call rejected with (any other rejection fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

/** The method parameters of a request: what the transport adds itself is left out. */
function methodParams(params: Record<string, string>): Record<string, string> {
  const own = { ...params };
  for (const name of ['samo_action', 'version', 'type', 'action']) delete own[name];
  return own;
}

describe('SamoAdapter directories of a departure city and a country', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('lists the countries of a departure city from SearchTour_STATES', async () => {
    const countries = await adapter.listCountries('2');

    expect(countries).toEqual([
      { externalId: '1867', name: 'Таиланд' },
      { externalId: '6', name: 'Турция' },
    ]);
    expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_STATES']);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2' });
  });

  it('lists the resorts of a country from SearchTour_TOWNS, Russian names first, each with its region (stage 10, part 3)', async () => {
    const resorts = await adapter.listResorts('2', '6');

    expect(resorts.skipped).toBe(0);
    expect(resorts.items).toEqual([
      {
        externalId: '14',
        countryExternalId: '6',
        name: 'Абу Даби',
        latinName: 'Abu-Dhabi',
        region: { externalId: '14', name: 'Абу Даби', latinName: 'Abu-Dhabi' },
      },
      {
        externalId: '5',
        countryExternalId: '6',
        name: 'Анталия',
        latinName: 'Antalya',
        region: { externalId: '6', name: 'Анталия', latinName: 'Antalya' },
      },
      {
        externalId: '4302',
        countryExternalId: '6',
        name: 'Белек',
        latinName: 'Belek',
        region: { externalId: '6', name: 'Анталия', latinName: 'Antalya' },
      },
      {
        externalId: '6',
        countryExternalId: '6',
        name: 'Кемер',
        latinName: 'Kemer',
        region: { externalId: '7', name: 'Кемер', latinName: 'Kemer' },
      },
    ]);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('lists the meal groups of a country from SearchTour_MEALS, one name when both are the same', async () => {
    const meals = await adapter.listMeals('2', '6');

    expect(meals.items).toEqual([
      { externalId: '126', name: 'AI' },
      { externalId: '2', name: 'BB' },
      { externalId: '3', name: 'FB' },
      { externalId: '124', name: 'HB' },
    ]);
    expect(fake.requests[0]).toMatchObject({ action: 'SearchTour_MEALS' });
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('lists the hotels of a country from SearchTour_HOTELS with category, groups and place', async () => {
    const hotels = await adapter.listHotels('2', '6');

    expect(hotels.skipped).toBe(0);
    expect(hotels.items).toEqual([
      {
        externalId: '16531',
        countryExternalId: '6',
        resortExternalId: '4302',
        name: 'Adora Golf Resort',
        stars: '*****',
        starKey: '5',
        starGroupKeys: ['484'],
        latitude: 36.574455,
        longitude: 30.582117,
      },
      {
        externalId: '4',
        countryExternalId: '6',
        resortExternalId: '5',
        name: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        stars: 'HV-1',
        starKey: '6',
        starGroupKeys: ['14'],
      },
      {
        externalId: '7',
        countryExternalId: '6',
        resortExternalId: '6',
        name: 'La Perla Beldibi (Kem)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
      {
        externalId: '5',
        countryExternalId: '6',
        resortExternalId: '5',
        name: 'Lara World (Ant)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
    ]);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('keeps a hotel without a category, groups or a usable place', async () => {
    fake.reply('SearchTour_HOTELS', {
      json: {
        SearchTour_HOTELS: [
          { id: '1', name: 'Villa', townKey: '5', star: '', starKey: '', starGroupList: '' },
          { id: '2', name: 'Zero', townKey: '5', latitude: '0', longitude: '0' },
          { id: '3', name: 'Half', townKey: '5', latitude: '36.5', longitude: '' },
          { id: '4', name: 'Off the globe', townKey: '5', latitude: '91', longitude: '30' },
          { id: '5', name: 'Groups', townKey: '5', starGroupList: ' 4, 14 ' },
        ],
      },
    });

    const hotels = await adapter.listHotels('2', '6');

    const base = { countryExternalId: '6', resortExternalId: '5', starGroupKeys: [] };
    expect(hotels.items).toEqual([
      { ...base, externalId: '1', name: 'Villa' },
      { ...base, externalId: '2', name: 'Zero' },
      { ...base, externalId: '3', name: 'Half' },
      { ...base, externalId: '4', name: 'Off the globe' },
      { ...base, externalId: '5', name: 'Groups', starGroupKeys: ['4', '14'] },
    ]);
  });

  it('answers each departure city and country with its own directory', async () => {
    fake.reply('SearchTour_STATES', (params) => ({
      json: {
        SearchTour_STATES: [{ id: params['TOWNFROMINC'] === '2' ? '6' : '1867', name: 'Страна' }],
      },
    }));

    expect(await adapter.listCountries('2')).toEqual([{ externalId: '6', name: 'Страна' }]);
    expect(await adapter.listCountries('16')).toEqual([{ externalId: '1867', name: 'Страна' }]);
  });

  it.each([
    ['listDepartures', () => adapter.listDepartures(), 'SearchTour_TOWNFROMS', 2],
    ['listCountries', () => adapter.listCountries('2'), 'SearchTour_STATES', 2],
    ['listDepartures', () => adapter.listDepartures(), 'SearchTour_TOWNFROMS', 5000033],
    ['listCountries', () => adapter.listCountries('2'), 'SearchTour_STATES', 5000033],
  ])(
    '%s reads "nothing found" (SAMO error %i) as an empty list',
    async (_name, call, action, samoError) => {
      fake.reply(action, { samoError, message: 'no data' });

      expect(await call()).toEqual([]);
    },
  );

  it.each([
    ['listResorts', () => adapter.listResorts('2', '6'), 'SearchTour_TOWNS', 2],
    ['listMeals', () => adapter.listMeals('2', '6'), 'SearchTour_MEALS', 2],
    ['listHotels', () => adapter.listHotels('2', '6'), 'SearchTour_HOTELS', 2],
    ['listResorts', () => adapter.listResorts('2', '6'), 'SearchTour_TOWNS', 5000033],
    ['listMeals', () => adapter.listMeals('2', '6'), 'SearchTour_MEALS', 5000033],
    ['listHotels', () => adapter.listHotels('2', '6'), 'SearchTour_HOTELS', 5000033],
  ])(
    '%s reads "nothing found" (SAMO error %i) as an empty directory',
    async (_name, call, action, samoError) => {
      fake.reply(action, { samoError, message: 'no data' });

      expect(await call()).toEqual({ items: [], skipped: 0, problems: [] });
    },
  );

  it('passes the other supplier errors through', async () => {
    fake.reply('SearchTour_HOTELS', { status: 503, raw: 'Service Unavailable' });

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_HOTELS' });
  });

  /** Fifteen hotels, the first `bad` of them without a resort. */
  const hotelsWithBadRows = (bad: number) => ({
    json: {
      SearchTour_HOTELS: Array.from({ length: 15 }, (_, index) =>
        index < bad
          ? { id: String(index + 1), name: `Hotel PERSONAL-${index}` }
          : { id: String(index + 1), name: `Hotel ${index}`, townKey: '5' },
      ),
    },
  });

  it('leaves out an unreadable hotel and keeps the rest, exactly at the threshold (1 of 15)', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(1));

    const hotels = await adapter.listHotels('2', '6');

    expect(hotels.items).toHaveLength(14);
    expect(hotels.skipped).toBe(1);
    expect(hotels.problems).toEqual(['[0].townKey']);
  });

  it('fails with unknown at one unreadable hotel over the threshold (2 of 15, 1 allowed)', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(2));

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/\(2 of 15 rows unreadable\)$/);
  });

  it('fails with unknown, naming the first field, when too many hotels are unreadable', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(10));

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(
      /^unexpected answer at SearchTour_HOTELS\[0\]\.townKey: .* \(10 of 15 rows unreadable\)$/,
    );
    expect(error.message).not.toContain('PERSONAL');
  });

  it('reads the departure cities strictly: one bad row fails the call', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Москва' },
          { id: '-3', name: 'Ош' },
        ],
      },
    });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\[1\]\.id: /);
  });

  it('fails with unknown when a directory is not a list', async () => {
    fake.reply('SearchTour_TOWNS', { json: { SearchTour_TOWNS: { items: [] } } });

    const error = await supplierError(adapter.listResorts('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNS: /);
  });

  it('gives the hotel directory a minute, more than the transport gives other calls', async () => {
    const quick = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, timeoutMs: 100 }),
      }),
    );
    fake.reply('SearchTour_HOTELS', { delayMs: 300 });
    fake.reply('SearchTour_TOWNS', { delayMs: 300 });

    expect((await quick.listHotels('2', '6')).items).toHaveLength(4);
    const error = await supplierError(quick.listResorts('2', '6'));
    expect(error).toMatchObject({ code: 'timeout', detail: 'no complete answer within 100 ms' });
    expect(SAMO_HOTELS_TIMEOUT_MS).toBe(60_000);
  });

  it.each([
    ['a departure city', () => adapter.listCountries('2&STATEINC=6'), 'TOWNFROMINC'],
    ['a country', () => adapter.listHotels('2', ''), 'STATEINC'],
  ])('refuses %s that is not a SAMO id without a request', async (_case, call, name) => {
    const error = await supplierError(call());

    expect(error.code).toBe('bad_request');
    expect(error.detail).toBe(`${name} must be a SAMO id`);
    expect(fake.requests).toEqual([]);
  });

  it('stops when the caller cancels a request in flight', async () => {
    fake.reply('SearchTour_HOTELS', { delayMs: 1_000 });
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    setTimeout(() => controller.abort(reason), 50);

    await expect(adapter.listHotels('2', '6', { signal: controller.signal })).rejects.toBe(reason);
  });
});
