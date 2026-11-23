import { randomBytes } from 'node:crypto';
import { OfferHotelLinksSchema, OfferHotelResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { hotelLinks, offers, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');

/** The links of the hotel of an offer in the card of a tour (stage 6, part 5c): read, set by a manager, cleared. */
describe('the links of the hotel of an offer', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: string;
  let manager: SignedInManager;
  let admin: SignedInManager;

  const request = (
    method: 'GET' | 'PUT',
    url: string,
    body?: unknown,
    as: SignedInManager | null = manager,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
      ...(body === undefined ? {} : { payload: body as object }),
    });
  /** An offer of Kompas of the hotel `hotelExternalId`, with the page of the hotel in its raw. */
  const offer = async (hotelExternalId = '16531') => {
    const [id] = await fixtures.offers(kompas);
    const [row] = await db.select({ raw: offers.raw }).from(offers).where(eq(offers.id, id!));
    await db
      .update(offers)
      .set({
        hotelExternalId,
        raw: {
          ...row!.raw,
          hotelUrl:
            'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
        },
      })
      .where(eq(offers.id, id!));
    return id!;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-hotel-links-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  });

  afterEach(async () => {
    await db.delete(hotelLinks).where(eq(hotelLinks.supplierId, kompas));
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the links with the description: the page at Kompas for the customer while Booking.com is not searched yet', async () => {
    const id = await offer();

    const res = await request('GET', `/offers/${id}/hotel`);

    expect(res.statusCode).toBe(200);
    const body = OfferHotelResponseSchema.parse(res.json());
    expect(body.links).toEqual({
      customer: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      booking: null,
      bookingStatus: 'pending',
      page: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      tour: null,
      pageRejected: null,
    });
    expect(body.rooms).toEqual([]);

    // A page of the site map refused by the name (stage 10, part 23): the card says which.
    await db
      .update(hotelLinks)
      .set({
        pageRejectedUrl: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle/',
        pageRejectedName: 'Red Castle Resort Ajman',
        pageRejectedAt: new Date(),
      })
      .where(eq(hotelLinks.externalId, '16531'));
    const refused = OfferHotelResponseSchema.parse(
      (await request('GET', `/offers/${id}/hotel`)).json(),
    );
    expect(refused.links.pageRejected).toBe('Red Castle Resort Ajman');
    expect(body.notes).toBeNull();
    expect(body.source).toBeNull();
  });

  it('lets a manager set the link at Booking.com, normalized, then clear it', async () => {
    const id = await offer();

    const set = await request('PUT', `/offers/${id}/booking-link`, {
      url: 'https://booking.com/hotel/ae/red-castle-sharjah.ru.html?aid=1',
    });

    expect(set.statusCode).toBe(200);
    expect(OfferHotelLinksSchema.parse(set.json())).toMatchObject({
      customer: 'https://www.booking.com/hotel/ae/red-castle-sharjah.html',
      booking: 'https://www.booking.com/hotel/ae/red-castle-sharjah.html',
      bookingStatus: 'manual',
    });
    const [row] = await db
      .select({ setBy: hotelLinks.bookingSetBy, status: hotelLinks.bookingStatus })
      .from(hotelLinks)
      .where(eq(hotelLinks.externalId, '16531'));
    expect(row).toEqual({ setBy: manager.manager.id, status: 'manual' });
    const read = OfferHotelResponseSchema.parse(
      (await request('GET', `/offers/${id}/hotel`)).json(),
    );
    expect(read.links.customer).toBe('https://www.booking.com/hotel/ae/red-castle-sharjah.html');

    const cleared = await request('PUT', `/offers/${id}/booking-link`, { url: null }, admin);
    expect(cleared.statusCode).toBe(200);
    expect(OfferHotelLinksSchema.parse(cleared.json())).toMatchObject({
      customer: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      booking: null,
      bookingStatus: 'none',
    });
  });

  it('refuses a link that is not a page of a hotel at Booking.com, an unknown offer and a request without a session', async () => {
    const id = await offer();

    const bad = await request('PUT', `/offers/${id}/booking-link`, {
      url: 'https://www.booking.com/searchresults.html',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ code: 'BAD_BOOKING_URL' });
    const malformed = await request('PUT', `/offers/${id}/booking-link`, { url: 'x'.repeat(600) });
    expect(malformed.statusCode).toBe(400);
    const missing = await request(
      'PUT',
      '/offers/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f99/booking-link',
      { url: null },
    );
    expect(missing.statusCode).toBe(404);
    const anonymous = await request('PUT', `/offers/${id}/booking-link`, { url: null }, null);
    expect(anonymous.statusCode).toBe(401);
  });
});
