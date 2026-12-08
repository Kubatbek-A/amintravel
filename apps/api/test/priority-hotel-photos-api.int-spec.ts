import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ApiErrorSchema,
  HOTEL_PHOTO_CAPTION_MAX as CONTRACT_CAPTION_MAX,
  HOTEL_PHOTO_KINDS as CONTRACT_KINDS,
  HOTEL_PHOTOS_MAX,
  HotelPhotoCoverageSchema,
  HotelPhotoErrorCode,
  HotelPhotoListResponseSchema,
  HotelPhotoSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_KINDS,
  hotelLinks,
  priorityHotelPhotos,
  priorityHotels,
  supplierHotelDetails,
  suppliers,
} from '../src/db/schema.js';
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
 * The agency's own photos of its hotels (stage 10, part 61; task 12, items 3 and 5): a manager
 * uploads, captions, orders and deletes them; the file is served without a session at its random
 * id; the limits; a chain has none; deleting the hotel removes the files; how many hotels shown in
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
  const upload = (body: object, id = hotelId, as: SignedInManager = manager) =>
    call('POST', `/priority-hotels/${id}/photos`, { as, body });
  const files = async () =>
    (await readdir(join(mediaDir, 'hotels', hotelId)).catch(() => [])).length;
  const codeOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json()).code;

  it('has the kinds and the length of a caption of the contract', () => {
    expect([...HOTEL_PHOTO_KINDS]).toEqual([...CONTRACT_KINDS]);
    expect(HOTEL_PHOTO_CAPTION_MAX).toBe(CONTRACT_CAPTION_MAX);
  });

  it('takes a JPEG of a manager or an administrator, keeps it in the storage of the files, serves it without a session', async () => {
    const first = await upload({
      kind: 'beach',
      caption: '  Песчаный   пляж ',
      data: jpeg().toString('base64'),
    });
    expect(first.statusCode).toBe(201);
    const photo = HotelPhotoSchema.parse(first.json());
    expect(photo).toMatchObject({ kind: 'beach', caption: 'Песчаный пляж', position: 0 });
    expect(photo.url).toBe(`/api/hotel-photos/${photo.id}`);
    const second = await upload(
      { kind: 'room', data: jpeg(853, 1280).toString('base64') },
      hotelId,
      admin,
    );
    expect(HotelPhotoSchema.parse(second.json())).toMatchObject({ caption: null, position: 1 });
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

  it('captions, orders and deletes them; refuses what is no JPEG, too large, past ten, a chain, a wrong order', async () => {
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

    // A PNG, a JPEG larger than 1280 points, one over 400 KB (the contract refuses its base64).
    const png = await upload({
      kind: 'hotel',
      data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64'),
    });
    expect(codeOf(png)).toBe(HotelPhotoErrorCode.badFile);
    expect(codeOf(await upload({ kind: 'hotel', data: jpeg(2000, 1000).toString('base64') }))).toBe(
      HotelPhotoErrorCode.badFile,
    );
    expect(
      (await upload({ kind: 'hotel', data: jpeg(1280, 853, 410 * 1024).toString('base64') }))
        .statusCode,
    ).toBe(400);

    for (let at = before.length; at < HOTEL_PHOTOS_MAX; at += 1) {
      expect(
        (await upload({ kind: 'territory', data: jpeg().toString('base64') })).statusCode,
      ).toBe(201);
    }
    const eleventh = await upload({ kind: 'territory', data: jpeg().toString('base64') });
    expect(eleventh.statusCode).toBe(409);
    expect(codeOf(eleventh)).toBe(HotelPhotoErrorCode.tooMany);
    // Nothing of the refused ones stays on the disk.
    expect(await files()).toBe(HOTEL_PHOTOS_MAX);

    const [chain] = await db
      .insert(priorityHotels)
      .values({ country: 'Турция', name: 'PHOTO CHAIN', kind: 'chain' })
      .returning();
    expect(
      codeOf(await upload({ kind: 'hotel', data: jpeg().toString('base64') }, chain!.id)),
    ).toBe(HotelPhotoErrorCode.chain);

    const gone = await call('DELETE', `/priority-hotels/${hotelId}/photos/${beach!.id}`);
    expect(gone.statusCode).toBe(204);
    expect(await files()).toBe(HOTEL_PHOTOS_MAX - 1);
    expect(
      (await call('DELETE', `/priority-hotels/${hotelId}/photos/${beach!.id}`)).statusCode,
    ).toBe(404);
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
      operator: 1,
      bookingOnly: 1,
      none: 1,
    });
    expect((await call('GET', '/hotel-photos/coverage')).statusCode).toBe(403);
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
