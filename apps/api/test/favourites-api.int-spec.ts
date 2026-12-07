import {
  ApiErrorSchema,
  FAVOURITE_SEARCHES_MAX,
  FAVOURITE_TOURS_MAX,
  FavouriteErrorCode,
  FavouriteSearchViewSchema,
  FavouriteSearchesResponseSchema,
  FavouriteToursResponseSchema,
  FavouriteTourViewSchema,
  type FavouriteSearchCreateInput,
  type SearchQuery,
  SupplierLinkResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  customers,
  favouriteSearches,
  favouriteTours,
  managers,
  offers,
  searches,
  suppliers,
} from '../src/db/schema.js';
import { bishkekDay, removeOldFavourites } from '../src/favourites/favourites-store.js';
import { removeOldSearches } from '../src/search/search-retention.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const ID = '01923d4e-0000-7000-8000-000000000000';

const dayFrom = (now: Date, days: number) => bishkekDay(new Date(now.getTime() + days * DAY_MS));

const QUERY: SearchQuery = {
  departure: 'Алматы',
  country: 'Вьетнам',
  resorts: ['Фукуок'],
  checkIn: { from: '2027-01-08', to: '2027-01-17' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

/**
 * `/api/favourites` (stage 10, part 63 — the task 8) over HTTP, in a database of its own: each
 * manager's own, the snapshot that outlives its search, the limits, the passed dates, the cleanup.
 */
describe('the routes of the favourites', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let owner: SignedInManager;
  let stranger: SignedInManager;
  let admin: SignedInManager;
  let kompasId: string;
  let counter = 0;

  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? owner).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  const codeOf = (body: unknown) => ApiErrorSchema.parse(body).code;

  /** A search made `daysAgo` days ago with one offer of Kompas, its ids of SAMO kept. */
  const seedOffer = async (daysAgo = 0, checkIn = '2027-01-10') => {
    const createdAt = new Date(Date.now() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `favourites-${(counter += 1)}`,
        partial: false,
        resultCount: 1,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    const [offer] = await db
      .insert(offers)
      .values({
        searchId: search!.id,
        rank: 1,
        supplierId: kompasId,
        externalOfferId: '0x1',
        request: { departureId: '912', countryId: '32', hotelId: '555' },
        hotelExternalId: '555',
        hotelName: 'Cuu Long Hotel Phu Quoc',
        resortExternalId: '77',
        resortName: 'Фукуок',
        stars: 4,
        room: 'Deluxe',
        meal: 'BB',
        checkIn,
        nights: 9,
        adults: 2,
        price: 1500,
        currency: 'USD',
        priceKgs: 130_500,
        fxRate: 87,
        hotelAvailability: 'yes' as const,
        flightThere: 'yes' as const,
        flightBack: 'few' as const,
        raw: {},
        createdAt,
      })
      .returning({ id: offers.id });
    return { searchId: search!.id, offerId: offer!.id };
  };

  const saveTour = (offerId: string, as = owner, extra: object = {}) =>
    call('POST', '/favourites/tours', { as, body: { offerId, ...extra } });

  const searchBody = (
    name: string,
    from = dayFrom(new Date(), 10),
    to = dayFrom(new Date(), 17),
  ): FavouriteSearchCreateInput => ({
    name,
    params: { ...QUERY, checkIn: { from, to }, mealFrom: 'breakfast', suppliers: ['kompas'] },
  });

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    db = app.get<Db>(DATABASE);
    owner = await signIn(app, { role: 'manager' });
    stranger = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('needs a session', async () => {
    for (const [method, url] of [
      ['GET', '/favourites/tours'],
      ['POST', '/favourites/tours'],
      ['GET', `/favourites/tours/${ID}`],
      ['DELETE', `/favourites/tours/${ID}`],
      ['GET', '/favourites/searches'],
      ['POST', '/favourites/searches'],
    ] as const) {
      expect((await call(method, url, { as: null })).statusCode).toBe(401);
    }
  });

  it("keeps each manager's own: another manager and an administrator see none of it", async () => {
    const { offerId } = await seedOffer();
    const saved = await saveTour(offerId);
    expect(saved.statusCode).toBe(201);
    const tour = FavouriteTourViewSchema.parse(saved.json());
    expect(tour).toMatchObject({ live: true, note: '', customer: null });
    expect(tour.offer).toMatchObject({
      id: offerId,
      hotel: 'Cuu Long Hotel Phu Quoc',
      price: 1500,
    });
    // The heart pressed again: the one saved, not another.
    expect(FavouriteTourViewSchema.parse((await saveTour(offerId)).json()).id).toBe(tour.id);

    const search = await call('POST', '/favourites/searches', { body: searchBody('Фукуок') });
    expect(search.statusCode).toBe(201);
    const searchId = FavouriteSearchViewSchema.parse(search.json()).id;

    for (const as of [stranger, admin]) {
      const tours = FavouriteToursResponseSchema.parse(
        (await call('GET', '/favourites/tours', { as })).json(),
      );
      expect(tours.tours).toEqual([]);
      const saved = FavouriteSearchesResponseSchema.parse(
        (await call('GET', '/favourites/searches', { as })).json(),
      );
      expect(saved.searches).toEqual([]);
      for (const url of [
        `/favourites/tours/${tour.id}`,
        `/favourites/tours/${tour.id}/supplier-link`,
        `/favourites/searches/${searchId}`,
      ]) {
        const read = await call('GET', url, { as });
        expect(read.statusCode).toBe(404);
        expect(codeOf(read.json())).toBe(FavouriteErrorCode.notFound);
      }
      expect((await call('POST', `/favourites/tours/${tour.id}/recheck`, { as })).statusCode).toBe(
        404,
      );
      expect((await call('DELETE', `/favourites/tours/${tour.id}`, { as })).statusCode).toBe(404);
      expect((await call('DELETE', `/favourites/searches/${searchId}`, { as })).statusCode).toBe(
        404,
      );
      expect(
        (await call('PATCH', `/favourites/tours/${tour.id}`, { as, body: { note: 'x' } }))
          .statusCode,
      ).toBe(404);
    }
    const mine = FavouriteToursResponseSchema.parse(
      (await call('GET', '/favourites/tours')).json(),
    );
    expect(mine.tours.map((one) => one.id)).toContain(tour.id);

    // The owner removes them.
    expect((await call('DELETE', `/favourites/tours/${tour.id}`)).statusCode).toBe(204);
    expect((await call('DELETE', `/favourites/searches/${searchId}`)).statusCode).toBe(204);
    expect((await call('GET', `/favourites/tours/${tour.id}`)).statusCode).toBe(404);
  });

  it('opens a saved tour after the cleanup removed its search', async () => {
    const { offerId, searchId } = await seedOffer(40);
    const saved = FavouriteTourViewSchema.parse(
      (
        await saveTour(offerId, owner, { note: 'для семьи', context: { flightKind: 'charter' } })
      ).json(),
    );
    const removed = await removeOldSearches(db, new Date());
    expect(removed.searches).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(searches).where(eq(searches.id, searchId))).toEqual([]);

    const read = await call('GET', `/favourites/tours/${saved.id}`);
    expect(read.statusCode).toBe(200);
    const tour = FavouriteTourViewSchema.parse(read.json());
    expect(tour.live).toBe(false);
    expect(tour.offer).toEqual(saved.offer);
    expect(tour).toMatchObject({ note: 'для семьи', flightKind: 'charter' });
    expect(tour.query?.departure).toBe('Алматы');

    // «Перейти к поставщику» by the ids of the snapshot.
    const link = SupplierLinkResponseSchema.parse(
      (await call('GET', `/favourites/tours/${saved.id}/supplier-link`)).json(),
    );
    expect(link.url).toContain('TOWNFROMINC=912');
    expect(link.url).toContain('HOTELS=555');
    // The recheck reads the snapshot: the supplier of the test is not set up — not confirmed.
    const recheck = await call('POST', `/favourites/tours/${saved.id}/recheck`);
    expect(recheck.statusCode).toBe(200);
    expect(recheck.json()).toMatchObject({ offerId, status: 'unconfirmed', price: 1500 });
  });

  it('links a customer and reads the favourites of one customer', async () => {
    const [customer] = await db
      .insert(customers)
      .values({ name: 'Айгуль' })
      .returning({ id: customers.id });
    const { offerId } = await seedOffer();
    const tour = FavouriteTourViewSchema.parse(
      (await saveTour(offerId, owner, { customerId: customer!.id })).json(),
    );
    expect(tour.customer).toMatchObject({ id: customer!.id, name: 'Айгуль' });
    const ofCustomer = FavouriteToursResponseSchema.parse(
      (await call('GET', `/favourites/tours?customerId=${customer!.id}`)).json(),
    );
    expect(ofCustomer.tours.map((one) => one.id)).toEqual([tour.id]);
    // Unlinked later: the tour stays.
    const unlinked = await call('PATCH', `/favourites/tours/${tour.id}`, {
      body: { customerId: null, note: 'смотрели 05.12' },
    });
    expect(FavouriteTourViewSchema.parse(unlinked.json())).toMatchObject({
      customer: null,
      note: 'смотрели 05.12',
    });
    const missing = await saveTour((await seedOffer()).offerId, owner, { customerId: ID });
    expect(codeOf(missing.json())).toBe(FavouriteErrorCode.customerNotFound);
  });

  it('holds the limits', async () => {
    const limited = await signIn(app, { role: 'manager' });
    const { offerId } = await seedOffer();
    const [row] = await db
      .select()
      .from(favouriteTours)
      .where(eq(favouriteTours.managerId, owner.manager.id))
      .limit(1);
    await db.insert(favouriteTours).values(
      Array.from({ length: FAVOURITE_TOURS_MAX }, () => ({
        managerId: limited.manager.id,
        hotelName: 'H',
        checkIn: '2027-01-10',
        snapshot: row!.snapshot,
      })),
    );
    const refused = await saveTour(offerId, limited);
    expect(refused.statusCode).toBe(409);
    expect(codeOf(refused.json())).toBe(FavouriteErrorCode.toursLimit);

    await db.insert(favouriteSearches).values(
      Array.from({ length: FAVOURITE_SEARCHES_MAX }, (_, at) => ({
        managerId: limited.manager.id,
        name: `S${at}`,
        params: searchBody('x').params,
      })),
    );
    const many = await call('POST', '/favourites/searches', {
      as: limited,
      body: searchBody('ещё'),
    });
    expect(many.statusCode).toBe(409);
    expect(codeOf(many.json())).toBe(FavouriteErrorCode.searchesLimit);
  });

  it('removes the passed ones on request, the long passed and those of a switched-off account by itself', async () => {
    const now = new Date();
    const manager = await signIn(app, { role: 'manager' });
    const past = await seedOffer(0, dayFrom(now, -3));
    const longPast = await seedOffer(0, dayFrom(now, -40));
    const ahead = await seedOffer(0, dayFrom(now, 20));
    const ids: Record<string, string> = {};
    for (const [key, one] of Object.entries({ past, longPast, ahead })) {
      ids[key] = FavouriteTourViewSchema.parse((await saveTour(one.offerId, manager)).json()).id;
    }
    await call('POST', '/favourites/searches', {
      as: manager,
      body: searchBody('прошёл', dayFrom(now, -10), dayFrom(now, -5)),
    });
    await call('POST', '/favourites/searches', { as: manager, body: searchBody('впереди') });

    // The cleanup: only the tour passed more than 30 days ago.
    await removeOldFavourites(db, now);
    const left = FavouriteToursResponseSchema.parse(
      (await call('GET', '/favourites/tours', { as: manager })).json(),
    );
    expect(left.tours.map((one) => one.id).sort()).toEqual([ids.past, ids.ahead].sort());

    // «Удалить все с прошедшей датой».
    expect((await call('DELETE', '/favourites/tours/passed', { as: manager })).json()).toEqual({
      removed: 1,
    });
    expect((await call('DELETE', '/favourites/searches/passed', { as: manager })).json()).toEqual({
      removed: 1,
    });
    const searchesLeft = FavouriteSearchesResponseSchema.parse(
      (await call('GET', '/favourites/searches', { as: manager })).json(),
    );
    expect(searchesLeft.searches.map((one) => one.name)).toEqual(['впереди']);

    // Switched off: everything of theirs goes with the next cleanup.
    await db.update(managers).set({ active: false }).where(eq(managers.id, manager.manager.id));
    await removeOldFavourites(db, now);
    expect(
      await db
        .select()
        .from(favouriteTours)
        .where(eq(favouriteTours.managerId, manager.manager.id)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(favouriteSearches)
        .where(eq(favouriteSearches.managerId, manager.manager.id)),
    ).toEqual([]);
  });

  it('refuses what cannot be read', async () => {
    expect((await call('GET', '/favourites/tours/x')).statusCode).toBe(400);
    expect((await call('POST', '/favourites/tours', { body: { offerId: 'x' } })).statusCode).toBe(
      400,
    );
    const gone = await saveTour(ID);
    expect(gone.statusCode).toBe(404);
    expect(codeOf(gone.json())).toBe(FavouriteErrorCode.offerNotFound);
    expect(
      (await call('POST', '/favourites/searches', { body: { ...searchBody(''), name: '' } }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await call('POST', '/favourites/tours', {
          body: { offerId: ID, note: 'x'.repeat(201) },
        })
      ).statusCode,
    ).toBe(400);
  });
});
