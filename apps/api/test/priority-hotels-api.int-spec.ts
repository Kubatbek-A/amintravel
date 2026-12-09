import {
  ApiErrorSchema,
  PRIORITY_HOTELS_PAGE_SIZE,
  type PriorityHotel,
  PriorityHotelListResponseSchema,
  PriorityHotelSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { supplierCountries, supplierHotels, suppliers } from '../src/db/schema.js';
import { BookingPhotoHotels } from '../src/priority-hotels/booking-photo-hotels.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const UNKNOWN = '01923d4e-0000-7000-8000-000000000000';
const NEW_HOTEL = {
  country: 'Турция',
  name: 'Sunny   Hill  Alanya ',
  resort: '  ',
  aliases: ['', ' Sunny Hill ', 'Sunny Hill'],
};

/**
 * `/api/priority-hotels` (stage 10, part 1): the agency's list of hotels for administrators — the
 * list by country with how many hotels of the catalogs each row matches, the filters, a new row, an
 * edit, switching off and deleting. A database of its own, migrated: the owner's lists are its rows.
 */
describe('the agency hotels of the «AI» section', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    // A catalog of Turkey at Kompas: two hotels of the list, one of a chain of it, one not in it.
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    await db
      .insert(supplierCountries)
      .values({ supplierId: kompas!.id, externalId: '6', name: 'Турция', latinName: 'Turkey' });
    await db.insert(supplierHotels).values(
      [
        ['1', 'Lago Hotel'],
        ['2', 'Rixos Downtown Antalya'],
        ['3', 'Rixos Sungate'],
        ['4', 'Sunny Beach Hotel'],
        ['5', 'Lago Hotel Copy'],
      ].map(([externalId, name]) => ({
        supplierId: kompas!.id,
        externalId: externalId!,
        countryExternalId: '6',
        resortExternalId: '50',
        name: name!,
        ...(name === 'Lago Hotel Copy' ? { latinName: 'LAGO HOTEL', active: false } : {}),
      })),
    );
  });

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? admin).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  const list = async (search = '') => {
    const res = await call('GET', `/priority-hotels${search}`);
    expect(res.statusCode).toBe(200);
    return PriorityHotelListResponseSchema.parse(res.json());
  };
  const names = (hotels: readonly PriorityHotel[]) => hotels.map((hotel) => hotel.name);

  it('is changed by administrators only, read by the managers too (stage 10, part 61: the photos)', async () => {
    const manager = await signIn(app, { role: 'manager' });
    const [first] = (await list()).hotels;
    for (const url of ['/priority-hotels', `/priority-hotels/${first!.id}`]) {
      expect((await call('GET', url, { as: manager })).statusCode).toBe(200);
      expect((await call('GET', url, { as: null })).statusCode).toBe(401);
    }

    for (const [method, url, body] of [
      ['POST', '/priority-hotels', NEW_HOTEL],
      ['PUT', `/priority-hotels/${first!.id}`, NEW_HOTEL],
      ['DELETE', `/priority-hotels/${first!.id}`, undefined],
    ] as const) {
      const refused = await call(method, url, { as: manager, ...(body && { body }) });
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, { as: null, ...(body && { body }) })).statusCode).toBe(401);
    }
  });

  it('lists the owner rows by country, resort and name, a page at a time, with every country', async () => {
    const first = await list();

    expect(first.total).toBe(366);
    expect(first.hotels).toHaveLength(PRIORITY_HOTELS_PAGE_SIZE);
    expect(first.nextOffset).toBe(PRIORITY_HOTELS_PAGE_SIZE);
    expect(first.countries).toEqual(['Вьетнам', 'ОАЭ', 'Таиланд', 'Турция']);
    expect(first.hotels[0]).toMatchObject({ country: 'Вьетнам', resort: 'Дананг' });
    const last = await list('?offset=300');
    expect(last.hotels).toHaveLength(66);
    expect(last.nextOffset).toBeNull();
    expect(last.hotels.at(-1)).toMatchObject({ country: 'Турция' });
  });

  it('counts the hotels of the catalogs a row matches: a hotel, its chain, nothing of a hotel switched off', async () => {
    const rixos = await list(
      `?q=${encodeURIComponent('rixos')}&country=${encodeURIComponent('Турция')}`,
    );

    expect(rixos.hotels.map((hotel) => [hotel.name, hotel.found])).toEqual([
      ['RIXOS', 1],
      ['RIXOS BELDIBI', 0],
      ['RIXOS PREMIUM TEKIROVA', 0],
      ['RIXOS SUNGATE', 1],
    ]);
    expect((await list('?q=lago')).hotels.map((hotel) => [hotel.name, hotel.found])).toEqual([
      ['LAGO HOTEL', 1],
    ]);
  });

  it('finds by a name, another name or the note, by country, mark and state', async () => {
    expect(names((await list(`?q=${encodeURIComponent('queens park')}`)).hotels)).toEqual([
      'RAI PREMIUM TEKIROVA',
    ]);
    expect(names((await list(`?q=${encodeURIComponent('молодёжный')}`)).hotels)).toEqual([
      'CORENDON PLAYA KEMER',
    ]);
    expect((await list(`?country=${encodeURIComponent('Турция')}&mark=first`)).total).toBe(30);
    expect((await list('?mark=last')).total).toBe(8);
    expect((await list(`?country=${encodeURIComponent('Вьетнам')}&mark=listed`)).total).toBe(64);
    expect((await list('?active=false')).total).toBe(0);
  });

  it('marks each hotel by the state of its reading of Booking.com and filters by it, as many as the block counts (stage 10, part 82)', async () => {
    const lago = (await list('?q=lago')).hotels[0]!;
    // Matched by the catalog, its page not searched yet.
    expect(lago.reading).toEqual({
      state: 'searching',
      photos: 0,
      rooms: 0,
      readAt: null,
      attemptedAt: null,
    });
    // A chain has no mark.
    expect(
      (await list(`?q=rixos&country=${encodeURIComponent('Турция')}`)).hotels.find(
        (hotel) => hotel.name === 'RIXOS',
      )?.reading,
    ).toBeNull();
    const searching = await list('?reading=searching');
    // In the order of the list: by resort, then name.
    expect(names(searching.hotels)).toEqual(['RIXOS SUNGATE', 'LAGO HOTEL']);
    expect(searching.hotels.every((hotel) => hotel.reading?.state === 'searching')).toBe(true);
    expect((await list('?reading=read')).total).toBe(0);
    // The numbers of the block «Чтение фото с Booking» and the marks of the rows agree.
    const block = await app.get(BookingPhotoHotels).overview();
    expect(searching.total).toBe(block.links.waiting);
    expect((await list('?reading=unmatched')).total).toBe(block.links.unmatched);
    expect((await list('?reading=waiting')).total).toBe(block.waiting);
    expect((await call('GET', '/priority-hotels?reading=nope')).statusCode).toBe(400);
  });

  it('adds a row with its texts cleaned, refuses one of the same name in its country and one advised first and last', async () => {
    const res = await call('POST', '/priority-hotels', { body: NEW_HOTEL });

    expect(res.statusCode).toBe(201);
    const hotel = PriorityHotelSchema.parse(res.json());
    expect(hotel).toMatchObject({
      country: 'Турция',
      name: 'Sunny Hill Alanya',
      resort: null,
      aliases: ['Sunny Hill'],
      kind: 'hotel',
      first: false,
      last: false,
      active: true,
      found: 0,
    });
    const again = await call('POST', '/priority-hotels', {
      body: { country: 'турция', name: 'SUNNY HILL ALANYA' },
    });
    expect(again.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(again.json()).code).toBe('PRIORITY_HOTEL_EXISTS');
    const both = await call('POST', '/priority-hotels', {
      body: { country: 'Турция', name: 'X', first: true, last: true },
    });
    expect(both.statusCode).toBe(400);
    // The line of the beach is a hotel's (stage 10, part 7): a chain has none, a line is 1 to 3.
    for (const body of [
      { country: 'Турция', name: 'Y', kind: 'chain', beachLine: 1 },
      { country: 'Турция', name: 'Y', beachLine: 4 },
    ]) {
      expect((await call('POST', '/priority-hotels', { body })).statusCode).toBe(400);
    }
    expect(hotel.beachLine).toBeNull();
    expect(
      PriorityHotelSchema.parse((await call('GET', `/priority-hotels/${hotel.id}`)).json()),
    ).toEqual(hotel);
  });

  it('edits a row, switches it off and deletes it; a row that is not there is 404', async () => {
    const [sunny] = (await list(`?q=${encodeURIComponent('sunny hill')}`)).hotels;
    const edited = await call('PUT', `/priority-hotels/${sunny!.id}`, {
      body: {
        country: 'Турция',
        name: 'Sunny Beach Hotel',
        resort: 'Аланья',
        first: true,
        segment: 'middle',
        adultsOnlyFrom: 16,
        beachLine: 2,
        note: ' пляж через дорогу ',
        active: false,
      },
    });

    expect(edited.statusCode).toBe(200);
    expect(PriorityHotelSchema.parse(edited.json())).toMatchObject({
      name: 'Sunny Beach Hotel',
      resort: 'Аланья',
      aliases: [],
      first: true,
      segment: 'middle',
      adultsOnlyFrom: 16,
      beachLine: 2,
      note: 'пляж через дорогу',
      active: false,
      found: 1,
    });
    expect(names((await list('?active=false')).hotels)).toEqual(['Sunny Beach Hotel']);
    const taken = await call('PUT', `/priority-hotels/${sunny!.id}`, {
      body: { country: 'Турция', name: 'lago hotel' },
    });
    expect(ApiErrorSchema.parse(taken.json()).code).toBe('PRIORITY_HOTEL_EXISTS');

    expect((await call('DELETE', `/priority-hotels/${sunny!.id}`)).statusCode).toBe(204);
    for (const [method, body] of [
      ['GET', undefined],
      ['PUT', NEW_HOTEL],
      ['DELETE', undefined],
    ] as const) {
      const gone = await call(method, `/priority-hotels/${sunny!.id}`, { ...(body && { body }) });
      expect(gone.statusCode).toBe(404);
      expect(ApiErrorSchema.parse(gone.json()).code).toBe('PRIORITY_HOTEL_NOT_FOUND');
    }
    expect((await call('GET', `/priority-hotels/${UNKNOWN}`)).statusCode).toBe(404);
    expect((await call('GET', '/priority-hotels/not-an-id')).statusCode).toBe(400);
  });
});
