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
const TOKEN = 'fakeSamoTokenOfferFlights0123456789';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as Record<string, unknown>;
/** The id of the live price of the block tour of Phu Quoc: its CATCLAIM. */
const ID = (read('kompas.almaty-phuquoc.1.price.json')['price'] as { id: string }).id;

describe('SamoAdapter: the flights of an offer alone, one request (stage 10, part 6)', () => {
  let fake: FakeSamoServer;
  const failures: SupplierFailure[] = [];
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
        onFailure: (failure) => failures.push(failure),
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    failures.length = 0;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks the monitor of the flights only, by CATCLAIM, and takes the flight there at the time of the price', async () => {
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: read('kompas.almaty-phuquoc.1.FreightMonitor_FREIGHTSBYPACKET.json'),
    });

    const chosen = await adapter.getOfferFlights({ externalId: ID, departureTimes: ['23:20'] });
    const open = await adapter.getOfferFlights({ externalId: ID });

    expect(fake.requests.map((request) => request.action)).toEqual([
      'FreightMonitor_FREIGHTSBYPACKET',
      'FreightMonitor_FREIGHTSBYPACKET',
    ]);
    expect(fake.requests.every((request) => request.params['CATCLAIM'] === ID)).toBe(true);
    expect(chosen?.there?.map((flight) => [flight.number, flight.arrival.time])).toEqual([
      ['VSV 5314', '08:30'],
    ]);
    expect(chosen?.there?.[0]?.arrivalDayShift).toBe(1);
    expect(chosen?.back?.map((flight) => flight.number)).toEqual(['VSV 5317']);
    expect(open?.there).toBeNull();
    expect(open?.thereOptions?.map((flight) => flight.number)).toEqual(['VSV 5316', 'VSV 5314']);
  });

  it('gives null when the request fails, and the failure goes to the log of the supplier', async () => {
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      status: 503,
      json: { error: 'Service Unavailable' },
    });

    expect(await adapter.getOfferFlights({ externalId: ID })).toBeNull();
    expect(failures.map((failure) => [failure.action, failure.code])).toEqual([
      ['FreightMonitor_FREIGHTSBYPACKET', 'unavailable'],
    ]);
  });

  it('refuses an id that cannot be a price before any request', async () => {
    await expect(adapter.getOfferFlights({ externalId: ' ' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    expect(fake.requests).toHaveLength(0);
  });
});
