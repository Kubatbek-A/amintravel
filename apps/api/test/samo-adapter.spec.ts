import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { SUPPLIER_CAPABILITIES } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-adapter';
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

describe('SamoAdapter', () => {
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

  it('knows the capabilities of the spec and declares every one but booking', () => {
    expect(SUPPLIER_CAPABILITIES).toEqual([
      'reference',
      'hotels',
      'search',
      'recheck',
      'hotelDetails',
      'hotelVariants',
      'calendar',
      'hotelSearch',
      'offerContents',
      'bookingCalc',
      'booking',
    ]);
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

  it('lists the departure cities from SearchTour_TOWNFROMS by their Russian nameAlt, keeping the Latin name', async () => {
    const departures = await adapter.listDepartures();

    expect(departures).toEqual([
      { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      { externalId: '16', name: 'Санкт-Петербург', latinName: 'St. Peterburg' },
    ]);
    expect(fake.requests.map((request) => request.params)).toEqual([
      { samo_action: 'api', version: '1.0', type: 'json', action: 'SearchTour_TOWNFROMS' },
    ]);
  });

  it('reads the field set of the method page and ids sent as numbers', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: 2, name: 'Москва', stateFromKey: 6, stateFromName: 'Россия' },
          { id: '16', name: ' Санкт-Петербург ', stateFromKey: '6', stateFromName: 'Россия' },
        ],
      },
    });

    expect(await adapter.listDepartures()).toEqual([
      { externalId: '2', name: 'Москва' },
      { externalId: '16', name: 'Санкт-Петербург' },
    ]);
  });

  it('falls back to name when nameAlt is empty or null', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Bishkek', nameAlt: '' },
          { id: '3', name: 'Osh', nameAlt: null },
        ],
      },
    });

    expect(await adapter.listDepartures()).toEqual([
      { externalId: '2', name: 'Bishkek' },
      { externalId: '3', name: 'Osh' },
    ]);
  });

  it('reads an empty list as no departures', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [] } });

    expect(await adapter.listDepartures()).toEqual([]);
  });

  it('fails with unknown, naming the field, when a field it uses is missing or wrong', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Bishkek-PERSONAL' },
          { id: '16', nameAlt: 'Ош' },
        ],
      },
    });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\[1\]\.name: /);
    expect(error.message).not.toContain('PERSONAL');
  });

  it.each([
    ['an id that is not a number', { id: 'two', name: 'Москва' }, '[0].id'],
    ['an empty name', { id: '2', name: '  ' }, '[0].name'],
  ])('fails with unknown on %s', async (_case, item, path) => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [item] } });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toContain(`SearchTour_TOWNFROMS${path}`);
  });

  it('fails with unknown when the list is not a list', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: { items: [] } } });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS: /);
  });

  it('passes the supplier errors through: a refused token is auth', async () => {
    const refused = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret('fake-other-token') },
        logger: silent,
      }),
    );

    const error = await supplierError(refused.listDepartures());

    expect(error).toMatchObject({ code: 'auth', action: 'SearchTour_TOWNFROMS', httpStatus: 403 });
  });

  it('stops when the caller cancels a request in flight', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    setTimeout(() => controller.abort(reason), 50);
    const started = performance.now();

    await expect(adapter.listDepartures({ signal: controller.signal })).rejects.toBe(reason);
    expect(performance.now() - started).toBeLessThan(800);
    expect(fake.requests).toHaveLength(1);
  });
});
