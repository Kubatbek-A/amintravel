import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenHotelDetails0123456789';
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

describe('SamoAdapter: the details of a hotel (Hotels_DETAILS, stage 5, part 6)', () => {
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

  it('declares hotel details and asks for a hotel by HOTELINC', async () => {
    const details = await adapter.getHotelDetails('16531');

    expect(adapter.capabilities.has('hotelDetails')).toBe(true);
    expect(fake.requests.map((request) => request.action)).toEqual(['Hotels_DETAILS']);
    expect(fake.requests[0]!.params).toMatchObject({ HOTELINC: '16531' });
    expect(details).toEqual({
      externalId: '16531',
      name: 'Adora Golf Resort',
      description:
        'Отель расположен на первой линии песчаного пляжа.\n\n• Открытый бассейн\n• Аквапарк',
      location: 'В 35 км от аэропорта Анталии.',
      address: 'Belek Turizm Merkezi',
      amenities: [
        { group: 'Общее', name: 'Wi-Fi' },
        { group: 'Общее', name: 'до аэропорта (км)', value: '35' },
      ],
      photos: [
        { url: 'https://samo.example/photos/16531/1.jpg', note: 'Главный корпус' },
        { url: 'https://samo.example/photos/16531/3.jpg' },
      ],
      skippedPhotos: 1,
    });
  });

  it('answers undefined when the supplier has nothing for the hotel', async () => {
    fake.reply('Hotels_DETAILS', { json: { Hotels_DETAILS: { error: 2, message: 'no data' } } });

    expect(await adapter.getHotelDetails('16531')).toBeUndefined();
  });

  it('answers undefined for the empty string Kompas and Crystal Bay give for a hotel they say nothing of (stage 5, part 6b)', async () => {
    fake.reply('Hotels_DETAILS', { json: { Hotels_DETAILS: '' } });

    expect(await adapter.getHotelDetails('16531')).toBeUndefined();
  });

  it('fails with the kind of the refusal, so the caller can leave the method alone', async () => {
    fake.reply('Hotels_DETAILS', { status: 403, json: { error: 'apiKey provided, but invalid' } });

    const error = await supplierError(adapter.getHotelDetails('16531'));

    expect(error).toMatchObject({ code: 'auth', action: 'Hotels_DETAILS', httpStatus: 403 });
  });

  it('refuses a hotel id that is not a SAMO id before any request', async () => {
    const error = await supplierError(adapter.getHotelDetails('16531&STATEINC=1'));

    expect(error).toMatchObject({ code: 'bad_request', action: 'Hotels_DETAILS' });
    expect(fake.requests).toHaveLength(0);
  });

  it('keeps no text and no photo link in which the token is seen, in any encoding', async () => {
    fake.reply('Hotels_DETAILS', {
      json: {
        Hotels_DETAILS: {
          id: 16531,
          description: `Описание для ${TOKEN.toLowerCase()}`,
          location: 'У моря',
          photos: [
            { url: `https://samo.example/p.jpg?oauth_token=${TOKEN}` },
            { url: `https://samo.example/p.jpg?key=${encodeURIComponent(TOKEN)}` },
            { url: 'https://samo.example/p.jpg?oauth_token=' },
            { url: 'https://samo.example/clean.jpg', note: `note ${TOKEN}` },
          ],
        },
      },
    });

    const details = await adapter.getHotelDetails('16531');

    expect(details).toEqual({
      externalId: '16531',
      location: 'У моря',
      photos: [{ url: 'https://samo.example/clean.jpg' }],
      skippedPhotos: 3,
    });
    expect(JSON.stringify(details).toLowerCase()).not.toContain(TOKEN.toLowerCase());
  });
});
