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
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenExtrasCalc0123456789';
const CHARGES = path.join(SAMO_FIXTURES_DIR, 'charges');
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as unknown;
/** What the transport wrote of each call: the log keeps the names of the parameters only. */
const logged: Record<string, unknown>[] = [];
const logger: SupplierLogger = {
  debug: (fields) => logged.push(fields),
  warn: (fields) => logged.push(fields),
};
const ID = '0x430A00000008000000039000000011000011D0000000006ADD2D40B526';

describe('SamoAdapter: the paid extras alone and the price of a draft of a claim (stage 10, part 41)', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    logged.length = 0;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks SearchTour_ADDITIONAL_SERVICES alone, by CATCLAIM in the currency of the price', async () => {
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: sample('kompas.ny-belek-innvista.SearchTour_ADDITIONAL_SERVICES.json'),
    });

    const extras = await adapter.getOfferExtras({ externalId: ID, currencyId: '3' });

    expect(
      fake.requests.map((one) => [one.action, one.params['CATCLAIM'], one.params['CURRENCY']]),
    ).toEqual([['SearchTour_ADDITIONAL_SERVICES', ID, '3']]);
    expect(extras?.map((one) => [one.name, one.price, one.currency, one.required])).toEqual([
      ['TR: NEW YEAR GALA DINNER', 200, 'EUR', true],
    ]);
  });

  it('tells «none» ([] for "") from «not answered» (null)', async () => {
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });
    expect(await adapter.getOfferExtras({ externalId: ID, currencyId: '2' })).toEqual([]);
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      status: 503,
      json: { error: 'Service Unavailable' },
    });
    expect(await adapter.getOfferExtras({ externalId: ID, currencyId: '2' })).toBeNull();
  });

  it('prices a draft by the three methods only, Booking_Init by POST, and reads no commission', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.block-phuket.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { json: sample('kompas.block-phuket.Booking_CalcClaim.json') });

    const priced = await adapter.calcOffer({ externalId: ID, currencyId: '2' });

    expect(priced).toEqual({
      status: 'priced',
      price: 2401.87,
      currency: 'USD',
      currencyId: '2',
      gdsFlight: false,
    });
    expect(JSON.stringify(priced)).not.toMatch(/commission|180\.14/u);
    expect(fake.requests.map((one) => [one.action, one.method, one.params])).toEqual([
      ['Booking_Init', 'POST', expect.objectContaining({ cat_claim: ID, booking_type: 'packet' })],
      [
        'Booking_GetClaimInfo',
        'GET',
        expect.objectContaining({ claim_guid: '04105B89-45BF-4991-9C35-7E8FA8C6A849' }),
      ],
      [
        'Booking_CalcClaim',
        'GET',
        expect.objectContaining({
          claim_guid: '04105B89-45BF-4991-9C35-7E8FA8C6A849',
          currency: '2',
        }),
      ],
    ]);
    // The log of the transport: names of the parameters, no value of the answer.
    expect(JSON.stringify(logged)).not.toMatch(/180\.14|2401\.87|04105B89/u);
  });

  it('says a scheduled flight sold apart (is_gds_freight): its price has no flight', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.gds-belek.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { json: sample('kompas.gds-belek.Booking_CalcClaim.json') });

    expect(await adapter.calcOffer({ externalId: ID, currencyId: '3' })).toEqual({
      status: 'priced',
      price: 1151.66,
      currency: 'EUR',
      currencyId: '3',
      gdsFlight: true,
    });
  });

  it('fails with the supplier’s error when a step fails', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.block-phuket.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { status: 503, json: { error: 'Service Unavailable' } });

    await expect(adapter.calcOffer({ externalId: ID, currencyId: '2' })).rejects.toBeInstanceOf(
      SupplierError,
    );
  });

  it('refuses an id that cannot be a price, or a currency that is not an id, before any request', async () => {
    await expect(adapter.calcOffer({ externalId: ' ', currencyId: '2' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    await expect(adapter.calcOffer({ externalId: ID, currencyId: 'USD' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    expect(fake.requests).toHaveLength(0);
  });
});

describe('SamoAdapter: a supplier whose API has no booking (Crystal Bay, 2026-12-01)', () => {
  it('is `off`, and is not asked again', async () => {
    const fake = await FakeSamoServer.start(TOKEN);
    try {
      const adapter = new SamoAdapter(
        new SamoTransport({
          supplierCode: 'crystalbay',
          credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
          logger,
          limits: () => SAMO_TRANSPORT_DEFAULTS,
        }),
      );
      fake.reply('Booking_Init', { json: sample('crystalbay.Booking_Init.json') });

      expect(await adapter.calcOffer({ externalId: ID, currencyId: '2' })).toEqual({
        status: 'off',
      });
      expect(await adapter.calcOffer({ externalId: ID, currencyId: '2' })).toEqual({
        status: 'off',
      });
      expect(fake.requests.map((one) => one.action)).toEqual(['Booking_Init']);
    } finally {
      await fake.close();
    }
  });
});
