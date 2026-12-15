import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ApiErrorSchema,
  HOTEL_PHOTO_CAPTION_MAX as CONTRACT_CAPTION_MAX,
  HOTEL_PHOTO_KINDS as CONTRACT_KINDS,
  HOTEL_OWN_PHOTOS_MAX,
  HotelPhotoCoverageSchema,
  HotelPhotoErrorCode,
  type HotelPhotoKind,
  HotelPhotoLinksRunSchema,
  HotelPhotoListResponseSchema,
  HotelPhotoReadingRunSchema,
  HotelPhotoReadingSchema,
  HotelPhotoSchema,
  HotelRoomListResponseSchema,
  SETTINGS,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import {
  aiRuns,
  bookingPhotoNights,
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_KINDS,
  hotelLinks,
  priorityHotelReads,
  priorityHotelPhotos,
  priorityHotelRooms,
  priorityHotels,
  settings,
  settingsHistory,
  supplierCountries,
  supplierHotelDetails,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { BookingPhotoNights } from '../src/priority-hotels/booking-photo-nights.js';
import {
  HotelPhotoChainError,
  HotelPhotoFileError,
  HotelPhotosFullError,
  HotelPhotosStore,
} from '../src/priority-hotels/hotel-photos-store.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The head of a JPEG of `width` × `height` (jpeg-size.spec.ts): all the API reads of it. */
function jpeg(width = 1280, height = 853, padding = 100): Buffer {
  return Buffer.concat([
    Buffer.from([
      0xff,
      0xd8,
      0xff,
      0xe0,
      0x00,
      0x06,
      0x4a,
      0x46,
      0x49,
      0x46,
      0xff,
      0xc0,
      0x00,
      0x0b,
      0x08,
      height >> 8,
      height & 0xff,
      width >> 8,
      width & 0xff,
      0x01,
      0x01,
      0x11,
      0x00,
      0xff,
      0xda,
      0x00,
      0x02,
    ]),
    Buffer.alloc(padding, 7),
    Buffer.from([0xff, 0xd9]),
  ]);
}

/**
 * The photos kept of the agency's hotels (stage 10, part 61): no one uploads one (part 65); a
 * manager captions, orders and deletes them; the file is served without a session at its random
 * id; the limits of the store; a chain has none; deleting the hotel removes the files; how many hotels shown in
 * 30 days have photos and whose. A database of its own, migrated.
 */
describe('the photos of the agency hotels', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let mediaDir: string;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let hotelId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    // «Прочитать сейчас» (part 72) puts a job in the queue of the night.
    await ensureQueuesAt(database.url);
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-hotel-photos-'));
    app = await createTestApp({
      databaseUrl: database.url,
      env: { MEDIA_DIR: mediaDir },
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
    const [hotel] = await db
      .insert(priorityHotels)
      .values({ country: 'Турция', name: 'Photo Test Palace' })
      .returning();
    hotelId = hotel!.id;
    // Stage 10, part 108: the requests to Booking.com on, as before it; a test of its own.
    await db.insert(settings).values({ key: 'hotels.bookingRequests', value: true });
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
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
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  /** A photo as the store keeps it: no route of the API takes a file (part 65). */
  const keep = (
    photo: { kind: HotelPhotoKind; caption: string | null; bytes: Buffer },
    id = hotelId,
  ) => app.get(HotelPhotosStore).add(manager.manager, id, photo);
  const files = async () =>
    (await readdir(join(mediaDir, 'hotels', hotelId)).catch(() => [])).length;
  const codeOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json()).code;

  it('has the kinds and the length of a caption of the contract', () => {
    expect([...HOTEL_PHOTO_KINDS]).toEqual([...CONTRACT_KINDS]);
    expect(HOTEL_PHOTO_CAPTION_MAX).toBe(CONTRACT_CAPTION_MAX);
  });

  it('takes no file of anyone: the route of the upload is gone (the owner, 2026-12-08, part 65)', async () => {
    for (const as of [manager, admin]) {
      const res = await call('POST', `/priority-hotels/${hotelId}/photos`, {
        as,
        body: { kind: 'hotel', data: jpeg().toString('base64') },
      });
      expect(res.statusCode).toBe(404);
    }
    expect(await files()).toBe(0);
    expect(await db.select().from(priorityHotelPhotos)).toEqual([]);
  });

  it('keeps a JPEG in the storage of the files, serves it without a session, lists it to a manager', async () => {
    const photo = await keep({ kind: 'beach', caption: 'Песчаный пляж', bytes: jpeg() });
    expect(photo).toMatchObject({
      kind: 'beach',
      caption: 'Песчаный пляж',
      position: 0,
      source: 'own',
      roomId: null,
      hidden: false,
    });
    expect(photo.url).toBe(`/api/hotel-photos/${photo.id}`);
    const second = await keep({ kind: 'room', caption: null, bytes: jpeg(853, 1280) });
    expect(second).toMatchObject({ caption: null, position: 1 });
    expect(await files()).toBe(2);

    const served = await app.inject({ method: 'GET', url: photo.url });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.rawPayload.equals(jpeg())).toBe(true);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/hotel-photos/01923d4e-0000-7000-8000-000000000000',
        })
      ).statusCode,
    ).toBe(404);

    const listed = HotelPhotoListResponseSchema.parse(
      (await call('GET', `/priority-hotels/${hotelId}/photos`)).json(),
    );
    expect(listed.photos.map((one) => one.kind)).toEqual(['beach', 'room']);
    expect((await call('GET', `/priority-hotels/${hotelId}/photos`, { as: null })).statusCode).toBe(
      401,
    );
  });

  it('captions, orders and deletes them; refuses a wrong order; keeps nothing that is no JPEG, too large, past ten, of a chain', async () => {
    const before = HotelPhotoListResponseSchema.parse(
      (await call('GET', `/priority-hotels/${hotelId}/photos`)).json(),
    ).photos;
    const [beach, room] = before;

    const changed = await call('PUT', `/priority-hotels/${hotelId}/photos/${room!.id}`, {
      body: { kind: 'hotel', caption: 'Главный корпус' },
    });
    expect(HotelPhotoSchema.parse(changed.json())).toMatchObject({
      kind: 'hotel',
      caption: 'Главный корпус',
    });
    const ordered = await call('PUT', `/priority-hotels/${hotelId}/photos/order`, {
      body: { ids: [room!.id, beach!.id] },
    });
    expect(HotelPhotoListResponseSchema.parse(ordered.json()).photos.map((one) => one.id)).toEqual([
      room!.id,
      beach!.id,
    ]);
    const wrong = await call('PUT', `/priority-hotels/${hotelId}/photos/order`, {
      body: { ids: [room!.id] },
    });
    expect(wrong.statusCode).toBe(400);
    expect(codeOf(wrong)).toBe(HotelPhotoErrorCode.badOrder);

    // A PNG, a JPEG larger than 1280 points, one over 400 KB.
    await expect(
      keep({
        kind: 'hotel',
        caption: null,
        bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      }),
    ).rejects.toBeInstanceOf(HotelPhotoFileError);
    await expect(
      keep({ kind: 'hotel', caption: null, bytes: jpeg(2000, 1000) }),
    ).rejects.toBeInstanceOf(HotelPhotoFileError);
    await expect(
      keep({ kind: 'hotel', caption: null, bytes: jpeg(1280, 853, 410 * 1024) }),
    ).rejects.toBeInstanceOf(HotelPhotoFileError);

    for (let at = before.length; at < HOTEL_OWN_PHOTOS_MAX; at += 1) {
      await keep({ kind: 'territory', caption: null, bytes: jpeg() });
    }
    await expect(keep({ kind: 'territory', caption: null, bytes: jpeg() })).rejects.toBeInstanceOf(
      HotelPhotosFullError,
    );
    // Nothing of the refused ones stays on the disk.
    expect(await files()).toBe(HOTEL_OWN_PHOTOS_MAX);

    const [chain] = await db
      .insert(priorityHotels)
      .values({ country: 'Турция', name: 'PHOTO CHAIN', kind: 'chain' })
      .returning();
    await expect(
      keep({ kind: 'hotel', caption: null, bytes: jpeg() }, chain!.id),
    ).rejects.toBeInstanceOf(HotelPhotoChainError);

    const gone = await call('DELETE', `/priority-hotels/${hotelId}/photos/${beach!.id}`);
    expect(gone.statusCode).toBe(204);
    expect(await files()).toBe(HOTEL_OWN_PHOTOS_MAX - 1);
    expect(
      (await call('DELETE', `/priority-hotels/${hotelId}/photos/${beach!.id}`)).statusCode,
    ).toBe(404);
  });

  it('hides a photo and shows it again, keeps a photo of a type of room a room’s, orders the photos of one type apart (stage 10, part 69)', async () => {
    const [own] = HotelPhotoListResponseSchema.parse(
      (await call('GET', `/priority-hotels/${hotelId}/photos`)).json(),
    ).photos;
    const hidden = await call('PUT', `/priority-hotels/${hotelId}/photos/${own!.id}`, {
      body: { kind: own!.kind, caption: own!.caption, hidden: true },
    });
    expect(HotelPhotoSchema.parse(hidden.json()).hidden).toBe(true);
    // Without `hidden` it stays as it is; a hidden photo is still served (the panel shows it).
    const kept = await call('PUT', `/priority-hotels/${hotelId}/photos/${own!.id}`, {
      body: { kind: own!.kind, caption: 'Снова' },
    });
    expect(HotelPhotoSchema.parse(kept.json())).toMatchObject({ hidden: true, caption: 'Снова' });
    expect((await app.inject({ method: 'GET', url: own!.url })).statusCode).toBe(200);
    await call('PUT', `/priority-hotels/${hotelId}/photos/${own!.id}`, {
      body: { kind: own!.kind, caption: own!.caption, hidden: false },
    });

    const [room] = await db
      .insert(priorityHotelRooms)
      .values({
        hotelId,
        bookingId: 77,
        name: 'Семейный',
        fullName: 'Семейный',
        readAt: new Date(),
      })
      .returning();
    const photos = await db
      .insert(priorityHotelPhotos)
      .values(
        [0, 1].map((position) => ({
          hotelId,
          kind: 'room' as const,
          roomId: room!.id,
          source: 'booking' as const,
          position,
          storageKey: `hotels/${hotelId}/room-${position}`,
          size: 10,
        })),
      )
      .returning();
    const refused = await call('PUT', `/priority-hotels/${hotelId}/photos/${photos[0]!.id}`, {
      body: { kind: 'pool', caption: null },
    });
    expect(refused.statusCode).toBe(400);
    expect(codeOf(refused)).toBe(HotelPhotoErrorCode.badKind);
    const ordered = await call('PUT', `/priority-hotels/${hotelId}/photos/order`, {
      body: { ids: [photos[1]!.id, photos[0]!.id] },
    });
    expect(HotelPhotoListResponseSchema.parse(ordered.json()).photos.map((one) => one.id)).toEqual([
      photos[1]!.id,
      photos[0]!.id,
    ]);
    // A general photo and one of a room are of two groups.
    const mixed = await call('PUT', `/priority-hotels/${hotelId}/photos/order`, {
      body: { ids: [photos[0]!.id, photos[1]!.id, own!.id] },
    });
    expect(codeOf(mixed)).toBe(HotelPhotoErrorCode.badOrder);
    // The list: the general photos first, then those of the type of room.
    const listed = HotelPhotoListResponseSchema.parse(
      (await call('GET', `/priority-hotels/${hotelId}/photos`)).json(),
    ).photos;
    expect(listed.slice(-2).map((one) => one.id)).toEqual([photos[1]!.id, photos[0]!.id]);
    await db.delete(priorityHotelRooms).where(eq(priorityHotelRooms.id, room!.id));
  });

  it('lists the types of rooms with what they hold and their categories; moves a photo to a type and back; refuses a type of another hotel; marks a photo changed (stage 10, part 72)', async () => {
    const [family, double] = await db
      .insert(priorityHotelRooms)
      .values([
        {
          hotelId,
          bookingId: 501,
          name: 'Семейный номер',
          fullName: 'Семейный номер (скидка 20%)',
          typeName: 'Семейный',
          adults: 2,
          children: 2,
          guests: 4,
          area: 38,
          beds: [
            [
              { kind: 'LARGE_DOUBLE_BED', count: 1 },
              { kind: 'SOFA_BED', count: 1 },
            ],
          ],
          extraBeds: 1,
          cots: 1,
          position: 1,
          readAt: new Date('2026-12-08T19:10:00Z'),
        },
        {
          hotelId,
          bookingId: 500,
          name: 'Двухместный номер',
          fullName: 'Двухместный номер',
          adults: 2,
          position: 0,
          readAt: new Date('2026-12-08T19:10:00Z'),
        },
      ])
      .returning();
    const res = await call('GET', `/priority-hotels/${hotelId}/rooms`);
    expect(res.statusCode).toBe(200);
    const { rooms } = HotelRoomListResponseSchema.parse(res.json());
    expect(rooms.map((room) => room.id)).toEqual([double!.id, family!.id]);
    expect(rooms[1]).toEqual({
      id: family!.id,
      name: 'Семейный номер',
      typeName: 'Семейный',
      adults: 2,
      children: 2,
      guests: 4,
      area: 38,
      beds: [
        [
          { kind: 'LARGE_DOUBLE_BED', count: 1 },
          { kind: 'SOFA_BED', count: 1 },
        ],
      ],
      extraBeds: 1,
      cots: 1,
      categories: ['single', 'double', 'family', 'extra_bed'],
      readAt: '2026-12-08T19:10:00.000Z',
    });
    expect(rooms[0]!.categories).toEqual(['single', 'double']);
    expect((await call('GET', `/priority-hotels/${hotelId}/rooms`, { as: null })).statusCode).toBe(
      401,
    );
    expect(
      (await call('GET', '/priority-hotels/01923d4e-0000-7000-8000-000000000000/rooms')).statusCode,
    ).toBe(404);

    const [general] = HotelPhotoListResponseSchema.parse(
      (await call('GET', `/priority-hotels/${hotelId}/photos`)).json(),
    ).photos.filter((photo) => photo.roomId === null);
    // A photo of a type shows a room.
    const notRoom = await call('PUT', `/priority-hotels/${hotelId}/photos/${general!.id}`, {
      body: { kind: 'pool', caption: null, roomId: family!.id },
    });
    expect(codeOf(notRoom)).toBe(HotelPhotoErrorCode.badKind);
    const [other] = await db
      .insert(priorityHotels)
      .values({ country: 'Турция', name: 'Other Photo Palace' })
      .returning();
    const [foreign] = await db
      .insert(priorityHotelRooms)
      .values({
        hotelId: other!.id,
        bookingId: 1,
        name: 'Чужой',
        fullName: 'Чужой',
        readAt: new Date(),
      })
      .returning();
    const refused = await call('PUT', `/priority-hotels/${hotelId}/photos/${general!.id}`, {
      body: { kind: 'room', caption: null, roomId: foreign!.id },
    });
    expect(refused.statusCode).toBe(400);
    expect(codeOf(refused)).toBe(HotelPhotoErrorCode.badRoom);

    const moved = await call('PUT', `/priority-hotels/${hotelId}/photos/${general!.id}`, {
      as: admin,
      body: { kind: 'room', caption: 'Вид из окна', roomId: family!.id },
    });
    expect(HotelPhotoSchema.parse(moved.json())).toMatchObject({
      kind: 'room',
      roomId: family!.id,
      caption: 'Вид из окна',
      position: 0,
      edited: true,
    });
    const [row] = await db
      .select({ editedAt: priorityHotelPhotos.editedAt })
      .from(priorityHotelPhotos)
      .where(eq(priorityHotelPhotos.id, general!.id));
    expect(row!.editedAt).toBeInstanceOf(Date);
    // Back among the general ones, the last of them.
    const back = await call('PUT', `/priority-hotels/${hotelId}/photos/${general!.id}`, {
      body: { kind: 'hotel', caption: null, roomId: null },
    });
    expect(HotelPhotoSchema.parse(back.json())).toMatchObject({ kind: 'hotel', roomId: null });
    // An order marks every photo of its group changed.
    const listed = HotelPhotoListResponseSchema.parse(
      (await call('GET', `/priority-hotels/${hotelId}/photos`)).json(),
    ).photos.filter((photo) => photo.roomId === null);
    const ordered = HotelPhotoListResponseSchema.parse(
      (
        await call('PUT', `/priority-hotels/${hotelId}/photos/order`, {
          body: { ids: listed.map((photo) => photo.id).reverse() },
        })
      ).json(),
    ).photos;
    expect(ordered.every((photo) => photo.edited)).toBe(true);
    await db.delete(priorityHotels).where(eq(priorityHotels.id, other!.id));
    await db
      .delete(priorityHotelRooms)
      .where(inArray(priorityHotelRooms.id, [family!.id, double!.id]));
  });

  it('counts the hotels shown in 30 days with photos — the agency’s, else the supplier’s — and the rest with a link at Booking.com (administrators)', async () => {
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    const now = new Date();
    await db.insert(hotelLinks).values([
      // Matches the row with photos by its name.
      {
        supplierId: kompas!.id,
        externalId: '1',
        name: 'Photo Test Palace 5*',
        country: 'Турция',
        shownAt: now,
      },
      {
        supplierId: kompas!.id,
        externalId: '2',
        name: 'Other Hotel',
        country: 'Турция',
        shownAt: now,
      },
      {
        supplierId: kompas!.id,
        externalId: '3',
        name: 'Third Hotel',
        country: 'Турция',
        shownAt: now,
        bookingStatus: 'found',
        bookingUrl: 'https://www.booking.com/hotel/tr/third.html',
      },
      {
        supplierId: kompas!.id,
        externalId: '4',
        name: 'Fourth Hotel',
        country: 'Турция',
        shownAt: now,
      },
      // Shown 31 days ago: not counted.
      {
        supplierId: kompas!.id,
        externalId: '5',
        name: 'Old Hotel',
        country: 'Турция',
        shownAt: new Date(now.getTime() - 31 * DAY_MS),
      },
    ]);
    await db.insert(supplierHotelDetails).values({
      supplierId: kompas!.id,
      externalId: '2',
      status: 'found',
      photos: [{ url: 'https://kompastour.com/a.jpg' }],
      source: 'page',
    });

    const res = await call('GET', '/hotel-photos/coverage', { as: admin });
    expect(HotelPhotoCoverageSchema.parse(res.json())).toEqual({
      days: 30,
      shown: 4,
      own: 1,
      ownBooking: 0,
      ownAgency: 1,
      operator: 1,
      bookingOnly: 1,
      none: 1,
    });
    // Stage 10, part 72: a hotel with a general photo of Booking.com counts as Booking's.
    const [first] = await db
      .select({ id: priorityHotelPhotos.id })
      .from(priorityHotelPhotos)
      .where(
        and(
          eq(priorityHotelPhotos.hotelId, hotelId),
          isNull(priorityHotelPhotos.roomId),
          eq(priorityHotelPhotos.hidden, false),
        ),
      )
      .limit(1);
    await db
      .update(priorityHotelPhotos)
      .set({ source: 'booking' })
      .where(eq(priorityHotelPhotos.id, first!.id));
    expect(
      HotelPhotoCoverageSchema.parse(
        (await call('GET', '/hotel-photos/coverage', { as: admin })).json(),
      ),
    ).toMatchObject({ own: 1, ownBooking: 1, ownAgency: 0 });
    await db
      .update(priorityHotelPhotos)
      .set({ source: 'own' })
      .where(eq(priorityHotelPhotos.id, first!.id));
    expect((await call('GET', '/hotel-photos/coverage')).statusCode).toBe(403);
  });

  it('shows an administrator the reading of Booking.com: on or off, the hotels, the folder, the nights (stage 10, part 70)', async () => {
    await db.insert(priorityHotelReads).values({
      hotelId,
      pageUrl: 'https://www.booking.com/hotel/tr/photo-test-palace.ru.html',
      outcome: 'ok',
      attemptedAt: new Date(),
      readAt: new Date(),
      nextAt: new Date(Date.now() + 90 * DAY_MS),
    });
    const nights = new BookingPhotoNights(db);
    await db.insert(bookingPhotoNights).values({
      startedAt: new Date(Date.now() - 400 * DAY_MS),
      finishedAt: new Date(Date.now() - 400 * DAY_MS),
      verdict: 'idle',
    });
    for (const [days, verdict] of [
      [2, 'bad'],
      [1, 'good'],
    ] as const) {
      const startedAt = new Date(Date.now() - days * DAY_MS);
      await nights.record({
        startedAt,
        finishedAt: new Date(startedAt.getTime() + 20 * 60_000),
        verdict,
        stopped: verdict === 'bad' ? 'check' : null,
        switchedOff: false,
        queued: 40,
        opened: verdict === 'bad' ? 3 : 40,
        ok: verdict === 'bad' ? 2 : 38,
        failed: verdict === 'bad' ? 0 : 2,
        unknown: 0,
        checks: verdict === 'bad' ? 1 : 0,
        rooms: 120,
        roomPhotos: 360,
        kinds: { hotel: 80, beach: 30 },
        fetched: 470,
        asked: 25,
        usedBytes: 70_000_000,
        limitBytes: 6000 * 1024 * 1024,
      });
    }
    // A night of more than a year ago goes when the next is written.
    expect(
      await db.select().from(bookingPhotoNights).where(eq(bookingPhotoNights.verdict, 'idle')),
    ).toEqual([]);

    const res = await call('GET', '/hotel-photos/reading', { as: admin });
    expect(res.statusCode).toBe(200);
    const reading = HotelPhotoReadingSchema.parse(res.json());
    expect(reading).toMatchObject({
      enabled: true,
      hotels: { read: 1, waiting: 0 },
      folder: { limitBytes: 6000 * 1024 * 1024 },
    });
    expect(reading.folder.usedBytes).toBeGreaterThan(0);
    expect(reading.nights.map((night) => night.verdict)).toEqual(['good', 'bad']);
    expect(reading.nights[1]).toMatchObject({
      stopped: 'check',
      checks: 1,
      kinds: { hotel: 80, beach: 30 },
      roomPhotos: 360,
      usedBytes: 70_000_000,
    });
    expect((await call('GET', '/hotel-photos/reading')).statusCode).toBe(403);
    expect((await call('GET', '/hotel-photos/reading', { as: null })).statusCode).toBe(401);
  });

  it('reads now at an administrator’s word: one reading in the queue, shown as waiting; none more while it waits; none with the reading off (stage 10, part 72)', async () => {
    expect(await new BookingPhotoNights(db).hadBrowser()).toBe(true);
    expect((await call('POST', '/hotel-photos/reading/run', { as: manager })).statusCode).toBe(403);
    expect((await call('POST', '/hotel-photos/reading/run', { as: null })).statusCode).toBe(401);
    const first = await call('POST', '/hotel-photos/reading/run', { as: admin });
    expect(first.statusCode).toBe(200);
    expect(HotelPhotoReadingRunSchema.parse(first.json())).toEqual({ status: 'queued' });
    const reading = HotelPhotoReadingSchema.parse(
      (await call('GET', '/hotel-photos/reading', { as: admin })).json(),
    );
    expect(reading.job).toBe('queued');
    const again = await call('POST', '/hotel-photos/reading/run', { as: admin });
    expect(HotelPhotoReadingRunSchema.parse(again.json())).toEqual({ status: 'already' });
    const jobs = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'booking.photos'`,
    );
    expect(jobs.rows[0]!.count).toBe(1);

    await db
      .insert(settings)
      .values({ key: 'hotels.bookingPhotos', value: false })
      .onConflictDoUpdate({ target: settings.key, set: { value: false } });
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'booking.photos'`);
    const off = await call('POST', '/hotel-photos/reading/run', { as: admin });
    expect(HotelPhotoReadingRunSchema.parse(off.json())).toEqual({ status: 'off' });
    expect(
      HotelPhotoReadingSchema.parse(
        (await call('GET', '/hotel-photos/reading', { as: admin })).json(),
      ).job,
    ).toBeNull();
    await db.delete(settings).where(eq(settings.key, 'hotels.bookingPhotos'));
  });

  it('asks Booking.com nothing at an administrator’s word while «Запросы к Booking.com» is off (stage 10, part 108)', async () => {
    await db
      .update(settings)
      .set({ value: false })
      .where(eq(settings.key, 'hotels.bookingRequests'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name IN ('booking.photos', 'hotel.link')`);
    try {
      const run = await call('POST', '/hotel-photos/reading/run', { as: admin });
      expect(HotelPhotoReadingRunSchema.parse(run.json())).toEqual({ status: 'off' });
      const links = await call('POST', '/hotel-photos/reading/links', { as: admin });
      expect(HotelPhotoLinksRunSchema.parse(links.json())).toMatchObject({
        status: 'off',
        queued: 0,
        reading: null,
      });
      const reading = HotelPhotoReadingSchema.parse(
        (await call('GET', '/hotel-photos/reading', { as: admin })).json(),
      );
      expect(reading.enabled).toBe(false);
      expect(reading.linkSearch!.stopped).toBe('off');
      const jobs = await db.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name IN ('booking.photos', 'hotel.link')`,
      );
      expect(jobs.rows[0]!.count).toBe(0);
    } finally {
      await db
        .update(settings)
        .set({ value: true })
        .where(eq(settings.key, 'hotels.bookingRequests'));
    }
  });

  it('searches the pages at Booking.com of the hotels of the list at an administrator’s word, the reading an hour later; the numbers in the reading (stage 10, part 76)', async () => {
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    await db
      .insert(supplierCountries)
      .values({ supplierId: kompas!.id, externalId: '6', name: 'Турция', latinName: 'Turkey' });
    await db.insert(supplierHotels).values({
      supplierId: kompas!.id,
      externalId: '76001',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Photo Test Palace 5*',
    });
    // The links of the coverage above are of other hotels shown: none here.
    await db.delete(hotelLinks);
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'booking.photos'`);
    expect((await call('POST', '/hotel-photos/reading/links', { as: manager })).statusCode).toBe(
      403,
    );
    expect((await call('POST', '/hotel-photos/reading/links', { as: null })).statusCode).toBe(401);

    const res = await call('POST', '/hotel-photos/reading/links', { as: admin });
    expect(res.statusCode).toBe(200);
    const run = HotelPhotoLinksRunSchema.parse(res.json());
    // The list of the migrations has hotels of the six countries; the catalog here — one of them.
    expect(run).toMatchObject({ status: 'queued', linked: 0, searched: 0, reading: 'queued' });
    expect(run.waiting).toBeGreaterThanOrEqual(1);
    expect(run.queued).toBe(run.waiting);
    expect(run.total).toBe(run.linked + run.waiting + run.searched + run.unmatched);
    expect(run.unmatched).toBeGreaterThan(0);
    const [row] = await db
      .select()
      .from(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, kompas!.id), eq(hotelLinks.externalId, '76001')));
    expect(row).toMatchObject({ name: 'Photo Test Palace 5*', country: 'Турция' });
    expect(row!.bookingStatus).toBe('pending');
    const jobs = await db.execute<{ name: string; key: string; later: boolean }>(
      sql`SELECT name, singleton_key AS key, start_after > now() + interval '50 minutes' AS later
          FROM pgboss.job WHERE name IN ('hotel.link', 'booking.photos') ORDER BY name`,
    );
    expect(jobs.rows).toEqual([
      { name: 'booking.photos', key: 'booking', later: true },
      { name: 'hotel.link', key: `${kompas!.id}:76001`, later: false },
    ]);

    const reading = HotelPhotoReadingSchema.parse(
      (await call('GET', '/hotel-photos/reading', { as: admin })).json(),
    );
    expect(reading.links).toEqual({
      total: run.total,
      linked: 0,
      waiting: run.waiting,
      searched: 0,
      unmatched: run.unmatched,
    });
    // Again: no second job of a hotel, no second reading.
    const again = HotelPhotoLinksRunSchema.parse(
      (await call('POST', '/hotel-photos/reading/links', { as: admin })).json(),
    );
    expect(again.reading).toBe('already');
    const count = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name IN ('hotel.link', 'booking.photos')`,
    );
    expect(count.rows[0]!.count).toBe(2);
    await db.execute(sql`DELETE FROM pgboss.job WHERE name IN ('hotel.link', 'booking.photos')`);
  });

  it('says how far the reading now is, when the one waiting starts, and why the searches of the links stop (stage 10, part 82)', async () => {
    const report = async () =>
      HotelPhotoReadingSchema.parse(
        (await call('GET', '/hotel-photos/reading', { as: admin })).json(),
      );
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'booking.photos'`);
    await db.delete(priorityHotelReads);
    // Nothing reads, nothing waits; the searches go on.
    expect(await report()).toMatchObject({
      job: null,
      progress: null,
      startsAt: null,
      linkSearch: { stopped: null },
    });
    expect((await report()).linkSearch!.left).toBe((await report()).links!.waiting);

    // A reading put in the queue for later: when it starts.
    expect((await call('POST', '/hotel-photos/reading/run', { as: admin })).statusCode).toBe(200);
    await db.execute(
      sql`UPDATE pgboss.job SET start_after = now() + interval '2 hours' WHERE name = 'booking.photos'`,
    );
    const waiting = await report();
    expect(waiting.job).toBe('queued');
    expect(Date.parse(waiting.startsAt!)).toBeGreaterThan(Date.now() + 60 * 60 * 1000);
    expect(waiting.progress).toBeNull();

    // Reading since ten minutes ago: the pages tried since then, of those and the hotels due.
    await db.execute(
      sql`UPDATE pgboss.job SET state = 'active', start_after = now() - interval '10 minutes', started_on = now() - interval '10 minutes' WHERE name = 'booking.photos'`,
    );
    const [other] = await db
      .insert(priorityHotels)
      .values({ country: 'Турция', name: 'Progress Test Hotel' })
      .returning();
    const page = 'https://www.booking.com/hotel/tr/progress.ru.html';
    const later = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await db.insert(priorityHotelReads).values([
      {
        hotelId,
        pageUrl: page,
        outcome: 'ok',
        attemptedAt: new Date(Date.now() - 5 * 60 * 1000),
        readAt: new Date(Date.now() - 5 * 60 * 1000),
        nextAt: later,
      },
      // Tried before this pass: not of it.
      {
        hotelId: other!.id,
        pageUrl: page,
        outcome: 'failed',
        attemptedAt: new Date(Date.now() - 60 * 60 * 1000),
        nextAt: later,
      },
    ]);
    const running = await report();
    expect(running.job).toBe('running');
    expect(running.startsAt).toBeNull();
    expect(running.progress).toMatchObject({ done: 1, of: 1 + running.hotels.waiting });
    expect(Date.parse(running.progress!.startedAt)).toBeLessThan(Date.now() - 9 * 60 * 1000);

    // The searches of the links: the daily limit reached today, or switched off.
    await db.insert(aiRuns).values(
      Array.from({ length: SETTINGS['hotels.bookingDailyLimit'].default }, () => ({
        model: 'gpt-6-luna',
        effort: 'low',
        source: 'hotel_link' as const,
        status: 'failed' as const,
        finishedAt: new Date(),
      })),
    );
    expect((await report()).linkSearch!.stopped).toBe('limit');
    await db
      .insert(settings)
      .values({ key: 'hotels.bookingLinks', value: false })
      .onConflictDoUpdate({ target: settings.key, set: { value: false } });
    expect((await report()).linkSearch!.stopped).toBe('off');

    await db.delete(settings).where(eq(settings.key, 'hotels.bookingLinks'));
    await db.delete(aiRuns).where(eq(aiRuns.source, 'hotel_link'));
    await db.delete(priorityHotelReads);
    await db.delete(priorityHotels).where(eq(priorityHotels.id, other!.id));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'booking.photos'`);
  });

  it('switches the reading off as an administrator would, once, with a line of the history (stage 10, part 70)', async () => {
    const nights = new BookingPhotoNights(db);

    expect(await nights.switchOff()).toBe(true);
    expect(await nights.switchOff()).toBe(false);
    expect(
      await db
        .select({ value: settings.value, updatedBy: settings.updatedBy })
        .from(settings)
        .where(eq(settings.key, 'hotels.bookingPhotos')),
    ).toEqual([{ value: false, updatedBy: null }]);
    expect(
      await db
        .select({
          oldValue: settingsHistory.oldValue,
          newValue: settingsHistory.newValue,
          managerId: settingsHistory.managerId,
        })
        .from(settingsHistory)
        .where(eq(settingsHistory.key, 'hotels.bookingPhotos')),
    ).toEqual([{ oldValue: null, newValue: false, managerId: null }]);
    const res = await call('GET', '/hotel-photos/reading', { as: admin });
    expect(HotelPhotoReadingSchema.parse(res.json()).enabled).toBe(false);
  });

  it('deletes the files of the photos with the hotel', async () => {
    expect(await files()).toBeGreaterThan(0);
    expect((await call('DELETE', `/priority-hotels/${hotelId}`, { as: admin })).statusCode).toBe(
      204,
    );
    expect(await files()).toBe(0);
    expect(
      await db.select().from(priorityHotelPhotos).where(eq(priorityHotelPhotos.hotelId, hotelId)),
    ).toEqual([]);
  });
});
