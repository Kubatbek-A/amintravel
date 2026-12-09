import { randomBytes, randomUUID } from 'node:crypto';
import { OfferHotelResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  offers,
  priorityHotelPhotos,
  priorityHotelRooms,
  priorityHotels,
  supplierHotelDetails,
  suppliers,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenOfferHotel0123456789';

/**
 * `GET /api/offers/:id/hotel` (stage 5, part 6): the description of the hotel of an offer, over
 * Kompas on a fake SAMO server answering `Hotels_DETAILS` from its derived fixture.
 */
describe('the description of the hotel of an offer', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: string;
  let manager: SignedInManager;

  const get = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  const switchDetails = (on: boolean) =>
    db.update(suppliers).set({ hotelDetails: on }).where(eq(suppliers.id, kompas));
  /** An offer of Kompas of the hotel `hotelExternalId`. */
  const offer = async (hotelExternalId = '16531') => {
    const [id] = await fixtures.offers(kompas);
    await db.update(offers).set({ hotelExternalId }).where(eq(offers.id, id!));
    return id!;
  };
  const details = () => fake.requests.filter((one) => one.action === 'Hotels_DETAILS');

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-offer-hotel-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    fake.reset();
    await db.delete(supplierHotelDetails).where(eq(supplierHotelDetails.supplierId, kompas));
    await switchDetails(false);
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
  });

  it('asks nothing of a supplier whose descriptions are off', async () => {
    const id = await offer();

    const res = await get(`/offers/${id}/hotel`);

    expect(res.statusCode).toBe(200);
    expect(OfferHotelResponseSchema.parse(res.json())).toEqual({
      status: 'off',
      description: null,
      location: null,
      transfer: null,
      address: null,
      amenities: [],
      photos: [],
      fetchedAt: null,
      source: null,
      rooms: [],
      notes: null,
      links: expect.objectContaining({ booking: null }) as unknown,
    });
    expect(details()).toHaveLength(0);
  });

  it('gives any manager the description and the https photos of the hotel, asking the supplier once', async () => {
    await switchDetails(true);
    const id = await offer();

    const first = await get(`/offers/${id}/hotel`);
    const second = await get(`/offers/${id}/hotel`);

    expect(first.statusCode).toBe(200);
    const body = OfferHotelResponseSchema.parse(first.json());
    expect(body).toMatchObject({
      status: 'found',
      description:
        'Отель расположен на первой линии песчаного пляжа.\n\n• Открытый бассейн\n• Аквапарк',
      location: 'В 35 км от аэропорта Анталии.',
      transfer: null,
      address: 'Belek Turizm Merkezi',
      amenities: [
        { group: 'Общее', name: 'Wi-Fi', value: null },
        { group: 'Общее', name: 'до аэропорта (км)', value: '35' },
      ],
      photos: [
        { url: 'https://samo.example/photos/16531/1.jpg', note: 'Главный корпус' },
        { url: 'https://samo.example/photos/16531/3.jpg', note: null },
      ],
    });
    expect(Date.parse(body.fetchedAt!)).toBeGreaterThan(Date.now() - 60_000);
    expect(second.json()).toEqual(first.json());
    expect(details().map((one) => one.params['HOTELINC'])).toEqual(['16531']);
  });

  it('gives the general photos of Booking.com first, then those of the room of the tour, then the supplier’s; none hidden (stage 10, part 71)', async () => {
    await switchDetails(true);
    const id = await offer();
    const [hotel] = await db
      .insert(priorityHotels)
      .values({ country: 'Турция', name: `Hotel 1 ${runId}`, aliases: ['Hotel 1'] })
      .returning();
    try {
      const [standard, family] = await db
        .insert(priorityHotelRooms)
        .values(
          ['Стандартный номер с 1 кроватью', 'Семейный номер'].map((name, position) => ({
            hotelId: hotel!.id,
            bookingId: position + 1,
            name,
            fullName: name,
            adults: 2,
            position,
            readAt: new Date(),
          })),
        )
        .returning();
      const made = await db
        .insert(priorityHotelPhotos)
        .values(
          (
            [
              ['room', family!.id, false],
              ['room', standard!.id, false],
              ['beach', null, true],
              ['beach', null, false],
              ['hotel', null, false],
              ['room', standard!.id, true],
            ] as const
          ).map(([kind, roomId, hidden], at) => ({
            hotelId: hotel!.id,
            kind,
            roomId,
            hidden,
            position: at,
            source: 'booking' as const,
            caption: roomId === null ? (kind === 'hotel' ? 'Отель' : 'Пляж') : null,
            storageKey: `hotels/${hotel!.id}/card-${at}`,
            size: 10,
          })),
        )
        .returning();
      const path = (at: number) => `/api/hotel-photos/${made[at]!.id}`;

      const response = await get(`/offers/${id}/hotel`);

      expect(response.statusCode).toBe(200);
      const card = OfferHotelResponseSchema.parse(response.json());
      // Part 72: each kept photo with its kind, those of the room of the tour marked; the type of
      // room of the tour apart, with what it holds and its categories.
      expect(card.photos).toEqual([
        { url: path(4), note: 'Отель', kind: 'hotel' },
        { url: path(3), note: 'Пляж', kind: 'beach' },
        // The room of the tour («STD») is the standard one; the family room is no room of it.
        {
          url: path(1),
          note: 'Стандартный номер с 1 кроватью',
          kind: 'room',
          tourRoom: true,
          room: 0,
        },
        // Part 81: the managers see every type of room with photos, the room of the tour first.
        { url: path(0), note: 'Семейный номер', kind: 'room', room: 1 },
        { url: 'https://samo.example/photos/16531/1.jpg', note: 'Главный корпус' },
        { url: 'https://samo.example/photos/16531/3.jpg', note: null },
      ]);
      expect(card.tourRoom).toEqual({
        name: 'Стандартный номер с 1 кроватью',
        adults: 2,
        children: null,
        guests: null,
        categories: ['single', 'double'],
      });
      expect(card.bookingRooms).toEqual([
        {
          name: 'Стандартный номер с 1 кроватью',
          adults: 2,
          children: null,
          guests: null,
          categories: ['single', 'double'],
          area: null,
          beds: [],
          extraBeds: null,
          cots: null,
          tourRoom: true,
          fits: false,
        },
        {
          name: 'Семейный номер',
          adults: 2,
          children: null,
          guests: null,
          categories: ['single', 'double', 'family'],
          area: null,
          beds: [],
          extraBeds: null,
          cots: null,
          tourRoom: false,
          fits: false,
        },
      ]);
    } finally {
      await db.delete(priorityHotels).where(eq(priorityHotels.id, hotel!.id));
    }
  });

  it('says the supplier has nothing, or did not answer, and never sends on a link with the token', async () => {
    await switchDetails(true);
    const nothing = await offer('101');
    const refused = await offer('102');
    const leaking = await offer('103');
    fake.reply('Hotels_DETAILS', (params) =>
      params['HOTELINC'] === '101'
        ? { json: { Hotels_DETAILS: { error: 2, message: 'no data' } } }
        : params['HOTELINC'] === '102'
          ? { status: 503, json: { error: 'Service Unavailable' } }
          : {
              json: {
                Hotels_DETAILS: {
                  id: 103,
                  photos: [
                    { url: `https://samo.example/p.jpg?oauth_token=${TOKEN}` },
                    { url: 'https://samo.example/ok.jpg' },
                  ],
                },
              },
            },
    );

    const none = await get(`/offers/${nothing}/hotel`);
    const unavailable = await get(`/offers/${refused}/hotel`);
    const clean = await get(`/offers/${leaking}/hotel`);

    expect(none.json()).toMatchObject({ status: 'none', photos: [] });
    expect(unavailable.json()).toMatchObject({ status: 'unavailable', description: null });
    expect(clean.json()).toMatchObject({
      status: 'found',
      photos: [{ url: 'https://samo.example/ok.jpg', note: null }],
    });
    for (const res of [none, unavailable, clean]) {
      expect(res.body.toLowerCase()).not.toContain(TOKEN.toLowerCase());
      expect(res.body).not.toContain(fake.baseUrl);
    }
  });

  it('gives the address and the features of a hotel Crystal Bay has no description of, and «none» for its empty answer (stage 5, part 6b)', async () => {
    await switchDetails(true);
    const sheraton = await offer('1117');
    const empty = await offer('1118');
    fake.reply('Hotels_DETAILS', (params) =>
      params['HOTELINC'] === '1117'
        ? {
            json: {
              Hotels_DETAILS: {
                id: 1117,
                name: 'Sheraton Phu Quoc Long Beach Resort',
                address: 'Bai Dai Area, Ganh Dau commune, Phu Quoc city, Kien Giang Province1',
                description: '',
                location: '',
                transfer: '',
                note: '',
                attributes: [{ group: 'Вид', name: 'Гарантия', type: 5, value: '1' }],
                rooms: [],
                photos: [],
              },
            },
          }
        : { json: { Hotels_DETAILS: '' } },
    );

    const found = await get(`/offers/${sheraton}/hotel`);
    const none = await get(`/offers/${empty}/hotel`);

    expect(OfferHotelResponseSchema.parse(found.json())).toMatchObject({
      status: 'found',
      description: null,
      location: null,
      transfer: null,
      address: 'Bai Dai Area, Ganh Dau commune, Phu Quoc city, Kien Giang Province1',
      amenities: [{ group: 'Вид', name: 'Гарантия', value: null }],
      photos: [],
    });
    expect(none.json()).toMatchObject({ status: 'none', address: null, amenities: [] });
  });

  it('answers 404 for an offer not stored, 400 for an id that is not one, 401 without a session', async () => {
    const missing = await get(`/offers/${randomUUID()}/hotel`);

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'OFFER_NOT_FOUND' });
    expect((await get('/offers/not-an-id/hotel')).statusCode).toBe(400);
    expect((await get(`/offers/${randomUUID()}/hotel`, null)).statusCode).toBe(401);
  });
});
