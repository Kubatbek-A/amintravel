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
const TOKEN = 'fakeSamoTokenOfferPackage0123456789';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as unknown;
/** The id of the live price of the block tour of Phuket: its CATCLAIM. */
const ID = (
  (read('kompas.block-almaty-phuket.price.json') as Record<string, unknown>)['price'] as {
    id: string;
  }
).id;

describe('SamoAdapter: the package of an offer alone, one request (stage 10, part 32a)', () => {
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

  it('asks SearchTour_PACKET only, by CATCLAIM, and reads the lines of the package', async () => {
    fake.reply('SearchTour_PACKET', {
      json: read('kompas.block-almaty-phuket.SearchTour_PACKET.json'),
    });

    const items = await adapter.getOfferPackage({ externalId: ID });

    expect(fake.requests.map((request) => [request.action, request.params['CATCLAIM']])).toEqual([
      ['SearchTour_PACKET', ID],
    ]);
    expect(items?.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'fee',
      'transfer',
      'flight',
    ]);
  });

  it('gives null when the request fails, and the failure goes to the log of the supplier', async () => {
    fake.reply('SearchTour_PACKET', { status: 503, json: { error: 'Service Unavailable' } });

    expect(await adapter.getOfferPackage({ externalId: ID })).toBeNull();
    expect(failures.map((failure) => [failure.action, failure.code])).toEqual([
      ['SearchTour_PACKET', 'unavailable'],
    ]);
  });

  it('refuses an id that cannot be a price before any request', async () => {
    await expect(adapter.getOfferPackage({ externalId: ' ' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    expect(fake.requests).toHaveLength(0);
  });
});
