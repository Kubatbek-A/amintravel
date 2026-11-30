import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierFailure } from '../src/suppliers/supplier-error-log.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenOfferContents0123456789';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as Record<string, unknown>;
const BLOCK = 'kompas.block-almaty-phuket';
/** The id of the live price of the block tour: its CATCLAIM. */
const ID = (read(`${BLOCK}.price.json`)['price'] as { id: string }).id;
const ACTIONS = [
  'FreightMonitor_FREIGHTSBYPACKET',
  'SearchTour_ADDITIONAL_SERVICES',
  'SearchTour_PACKET',
];

/** The fake answers the three methods with the live answers of `tour`, each after `delayMs`. */
function serve(fake: FakeSamoServer, tour: string, delayMs = 0): void {
  for (const action of ['SearchTour_PACKET', 'FreightMonitor_FREIGHTSBYPACKET']) {
    fake.reply(action, { delayMs, json: read(`${tour}.${action}.json`) });
  }
  fake.reply('SearchTour_ADDITIONAL_SERVICES', (params) => ({
    delayMs,
    json: read(
      `${tour}.SearchTour_ADDITIONAL_SERVICES${params['CURRENCY'] === undefined ? '' : '.usd'}.json`,
    ),
  }));
}

describe('SamoAdapter: the package, the flights and the paid extras of an offer (stage 9, part 5)', () => {
  let fake: FakeSamoServer;
  let maxConcurrency = 3;
  const failures: SupplierFailure[] = [];
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency }),
        onFailure: (failure) => failures.push(failure),
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    failures.length = 0;
    maxConcurrency = 3;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('declares offerContents and asks the three methods at once by CATCLAIM, the extras in the currency asked', async () => {
    serve(fake, BLOCK, 100);

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(adapter.capabilities.has('offerContents')).toBe(true);
    expect(fake.requests.map((request) => request.action).sort()).toEqual(ACTIONS);
    expect(fake.requests.every((request) => request.params['CATCLAIM'] === ID)).toBe(true);
    expect(
      fake.requests.find((request) => request.action === 'SearchTour_ADDITIONAL_SERVICES')!.params[
        'CURRENCY'
      ],
    ).toBe('2');
    expect(fake.maxInFlight).toBe(3);
    expect(contents.items).toHaveLength(8);
    expect(contents.there?.[0]).toMatchObject({ number: 'VSV 5229', departure: { time: '02:00' } });
    expect(contents.back?.[0]).toMatchObject({ number: 'VSV 5230', arrival: { time: '18:00' } });
    expect(contents.extras?.[0]).toMatchObject({ price: 421, currency: 'USD' });
  });

  it('keeps within the requests at a time of the supplier', async () => {
    maxConcurrency = 1;
    serve(fake, BLOCK, 50);

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(fake.maxInFlight).toBe(1);
    expect(fake.requests).toHaveLength(3);
    expect(contents.items).not.toBeNull();
  });

  it('asks the extras without CURRENCY when the offer has no currency id: in the supplier own', async () => {
    serve(fake, BLOCK);

    const contents = await adapter.getOfferContents({ externalId: ID });

    const extras = fake.requests.find(
      (request) => request.action === 'SearchTour_ADDITIONAL_SERVICES',
    )!;
    expect(extras.params).not.toHaveProperty('CURRENCY');
    expect(contents.extras?.[0]).toMatchObject({ price: 190_002, currency: 'KZT' });
  });

  it('takes the flight there at a time of the price among the flights of a day, else tells them as options (stage 9, part 5b)', async () => {
    fake.reply('SearchTour_PACKET', { json: { SearchTour_PACKET: [] } });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: read('kompas.almaty-phuquoc.1.FreightMonitor_FREIGHTSBYPACKET.json'),
    });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });

    const chosen = await adapter.getOfferContents({ externalId: ID, departureTimes: ['00:05'] });
    const open = await adapter.getOfferContents({ externalId: ID });

    expect(chosen.there?.map((flight) => flight.number)).toEqual(['VSV 5316']);
    expect(chosen).not.toHaveProperty('thereOptions');
    expect(open.there).toBeNull();
    expect(open.thereOptions?.map((flight) => flight.number)).toEqual(['VSV 5316', 'VSV 5314']);
    expect(open.back?.map((flight) => flight.number)).toEqual(['VSV 5317']);
    // `""` — no extras (stage 10, part 41).
    expect(open).toMatchObject({ items: null, extras: [], failed: 0 });
  });

  it('gives null for a method that fails, keeps the others, and the failure goes to the log of the supplier', async () => {
    serve(fake, BLOCK);
    fake.reply('SearchTour_PACKET', { status: 503, json: { error: 'Service Unavailable' } });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { samoError: 50000, message: 'Unknown Office' });

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(contents.items).toBeNull();
    expect(contents.extras).toBeNull();
    expect(contents.failed).toBe(2);
    expect(contents.there?.[0]?.number).toBe('VSV 5229');
    expect(failures.map((failure) => [failure.action, failure.code]).sort()).toEqual([
      ['SearchTour_ADDITIONAL_SERVICES', 'unknown'],
      ['SearchTour_PACKET', 'unavailable'],
    ]);
  });

  it('counts every request that failed, and a supplier that answers none fails all three', async () => {
    for (const action of [
      'SearchTour_PACKET',
      'FreightMonitor_FREIGHTSBYPACKET',
      'SearchTour_ADDITIONAL_SERVICES',
    ]) {
      fake.reply(action, { status: 503, json: { error: 'Service Unavailable' } });
    }

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(contents).toEqual({ items: null, there: null, back: null, extras: null, failed: 3 });
  });

  it('answers nothing said for each answer of the live check to an id of no tour', async () => {
    const errors = read('errors.json') as Record<string, Record<string, { text: string }>>;
    for (const [request, answers] of Object.entries(errors)) {
      fake.reset();
      const parts = {
        SearchTour_PACKET: 'packet',
        SearchTour_ADDITIONAL_SERVICES: 'extras',
        FreightMonitor_FREIGHTSBYPACKET: 'freights',
      } as const;
      for (const [action, part] of Object.entries(parts)) {
        fake.reply(action, { raw: answers[part]!.text, contentType: 'application/json' });
      }

      const contents = await adapter.getOfferContents({ externalId: '0x00', currencyId: '2' });

      expect(contents, request).toMatchObject({
        items: null,
        there: null,
        back: null,
        // `""` is «no extras» (stage 10, part 41): the code never sends an id of no tour.
        extras: answers['extras']!.text.includes('""') ? [] : null,
      });
      // Only the answer of an error of the supplier is a failure (`zeroed`).
      expect(contents.failed, request).toBe(request === 'zeroed' ? 1 : 0);
    }
  });

  it('gives the stand-ins of a scheduled flight as no flight', async () => {
    serve(fake, 'kompas.gds-bishkek-istanbul');

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '3' });

    expect(contents.there).toBeNull();
    expect(contents.back).toBeNull();
    expect(contents.items?.map((item) => item.kind)).toContain('hotel');
  });

  it('refuses an empty or too long id before any request, and gives up with its caller', async () => {
    for (const externalId of ['', ' ', `0x${'0'.repeat(1_000)}`]) {
      const error: unknown = await adapter
        .getOfferContents({ externalId })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SupplierError);
      expect((error as SupplierError).code).toBe('bad_request');
    }
    expect(fake.requests).toHaveLength(0);
    const refused: unknown = await adapter
      .getOfferContents({ externalId: ID, currencyId: 'USD' })
      .catch((e: unknown) => e);
    expect((refused as SupplierError).code).toBe('bad_request');
    expect(fake.requests).toHaveLength(0);

    serve(fake, BLOCK, 1_000);
    const controller = new AbortController();
    const asked = adapter.getOfferContents({ externalId: ID }, { signal: controller.signal });
    setTimeout(() => controller.abort(new Error('the turn ended')), 50);
    await expect(asked).rejects.toThrow('the turn ended');
  });
});
