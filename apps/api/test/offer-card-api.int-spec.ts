import { randomBytes, randomUUID } from 'node:crypto';
import { OfferDetailsSchema, ShownOffersResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversationOffers, offers, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');

/** What the adapter of SAMO keeps of a live price of Kompas (samo-prices.ts, `details`). */
const RAW = {
  tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
  programType: 'Стандарт',
  placement: '2ADL',
  checkOut: '2026-11-10',
  hotelAvailability: 'RRRR',
  specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
  bookable: true,
  hotelNights: 7,
  hotelUrl: 'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
  hotelAttributes: ['Family', '2-я береговая линия'],
  roomNote: 'Вид на море',
  earlyBooking: true,
  specialOfferUntil: '2027-03-31',
  cancelBefore: '2026-11-01',
  cancelPenalty: 150.5,
  cancelPenaltyCurrency: 'USD',
  receivingParty: 'TOUROPERATOR KOMPAS TOO',
};

/** `GET /api/offers/:id` and `GET /api/conversations/:id/offers` (stage 4, part 7). */
describe('the card of a tour and the offers the AI showed a conversation', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: { id: string; name: string };
  let manager: SignedInManager;

  const get = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-offer-card-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives any manager everything stored of an offer, with what the supplier said of it', async () => {
    const [offerId] = await fixtures.offers(kompas.id);
    await db.update(offers).set({ raw: RAW }).where(eq(offers.id, offerId!));

    const res = await get(`/offers/${offerId!.toUpperCase()}`);

    expect(res.statusCode).toBe(200);
    const card = OfferDetailsSchema.parse(res.json());
    expect(card).toMatchObject({
      id: offerId,
      supplier: 'kompas',
      supplierName: kompas.name,
      hotel: 'Hotel 1',
      resort: 'Кемер',
      checkIn: '2026-11-03',
      nights: 7,
      price: 1_000,
      currency: 'USD',
      checkOut: '2026-11-10',
      hotelNights: 7,
      tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
      programType: 'Стандарт',
      placement: '2ADL',
      specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
      specialOfferUntil: '2027-03-31',
      earlyBooking: true,
      flight: null,
      hotelAttributes: ['Family', '2-я береговая линия'],
      roomNote: 'Вид на море',
      mealNote: null,
      cancelBefore: '2026-11-01',
      cancelPenalty: 150.5,
      cancelPenaltyCurrency: 'USD',
      receivingParty: 'TOUROPERATOR KOMPAS TOO',
      hotelUrl: RAW.hotelUrl,
      tourUrl: null,
      bookable: true,
    });
    expect(Date.parse(card.foundAt)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('reads what an older release stored, and a field of another form, as not said', async () => {
    const [older, odd] = await fixtures.offers(kompas.id, 2);
    await db
      .update(offers)
      .set({
        raw: {
          tour: 'Antalya for online',
          checkOut: 'soon',
          hotelUrl: 'javascript:alert(1)',
          tourUrl: 'http://192.168.0.38/tour',
          hotelAttributes: 'Family',
          cancelPenalty: '150',
          earlyBooking: 'yes',
          note: '',
        },
      })
      .where(eq(offers.id, odd!));

    const plain = OfferDetailsSchema.parse((await get(`/offers/${older!}`)).json());
    const malformed = OfferDetailsSchema.parse((await get(`/offers/${odd!}`)).json());

    expect(plain).toMatchObject({
      checkOut: null,
      tour: null,
      hotelAttributes: [],
      earlyBooking: false,
      bookable: null,
    });
    expect(malformed).toMatchObject({
      tour: 'Antalya for online',
      checkOut: null,
      hotelUrl: null,
      tourUrl: null,
      hotelAttributes: [],
      cancelPenalty: null,
      earlyBooking: false,
      note: null,
    });
  });

  it('answers 404 for an offer not stored, 400 for an id that is not one, 401 without a session', async () => {
    const missing = await get(`/offers/${randomUUID()}`);

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'OFFER_NOT_FOUND' });
    expect((await get('/offers/not-an-id')).statusCode).toBe(400);
    expect((await get(`/offers/${randomUUID()}`, null)).statusCode).toBe(401);
  });

  it('lists the offers the AI showed a conversation by their numbers, and nothing of another', async () => {
    const conversation = await fixtures.conversation();
    const other = await fixtures.conversation();
    const ids = await fixtures.offers(kompas.id, 3);
    await db.insert(conversationOffers).values([
      { conversationId: conversation.id, offerId: ids[2]!, number: 2 },
      { conversationId: conversation.id, offerId: ids[0]!, number: 1 },
      { conversationId: other.id, offerId: ids[1]!, number: 1 },
    ]);

    const res = await get(`/conversations/${conversation.id}/offers`);

    expect(res.statusCode).toBe(200);
    const body = ShownOffersResponseSchema.parse(res.json());
    expect(body.offers.map((shown) => [shown.label, shown.offer.id, shown.offer.hotel])).toEqual([
      ['№1', ids[0], 'Hotel 1'],
      ['№2', ids[2], 'Hotel 3'],
    ]);
    expect(
      ShownOffersResponseSchema.parse((await get(`/conversations/${randomUUID()}/offers`)).json()),
    ).toEqual({ offers: [] });
    expect((await get('/conversations/not-an-id/offers')).statusCode).toBe(400);
    expect((await get(`/conversations/${conversation.id}/offers`, null)).statusCode).toBe(401);
  });
});
