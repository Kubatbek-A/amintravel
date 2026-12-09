import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { SETTINGS, type SettingKey } from '@amin/contracts';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  aiRuns,
  bookingPhotoNights,
  hotelLinks,
  type Manager,
  priorityHotelPhotos,
  priorityHotelReads,
  priorityHotelRooms,
  priorityHotels,
  suppliers,
} from '../src/db/schema.js';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { ModelError, NoKeyModelClient } from '../src/ai/model-client.js';
import { modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import {
  type BookingHotelPage,
  type BookingPage,
  readBookingPage,
} from '../src/hotels/booking-page.js';
import {
  BOOKING_PHOTO_KINDS,
  BOOKING_PHOTO_LIMITS,
  pickBookingGallery,
} from '../src/hotels/booking-photo-kinds.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { BookingLinkHotels } from '../src/priority-hotels/booking-link-hotels.js';
import { BookingPhotoNights } from '../src/priority-hotels/booking-photo-nights.js';
import { BookingPhotoHotels } from '../src/priority-hotels/booking-photo-hotels.js';
import { BookingPhotosIngest } from '../src/priority-hotels/booking-photos-ingest.js';
import {
  type HotelPhotoLabel,
  type HotelPhotoLabeler,
  OpenAiHotelPhotoLabeler,
} from '../src/priority-hotels/hotel-photo-labeler.js';
import { HotelPhotosStore } from '../src/priority-hotels/hotel-photos-store.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The head of a JPEG of `width` × `height` (jpeg-size.spec.ts): all the reader checks of it. */
function jpeg(width = 1024, height = 768, padding = 100): Uint8Array {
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

/** A page saved by the probe of 2026-12-08 (docs/discovery/12-booking-pages-probe.md), in Russian. */
function sample(name: string): BookingHotelPage {
  const file = new URL(
    `../../../docs/discovery/booking-probe/samples/${name}.html.gz`,
    import.meta.url,
  );
  const page = readBookingPage(gunzipSync(readFileSync(file)).toString('utf8'));
  if (page.state !== 'hotel') throw new Error(`${name} is read as ${page.state}`);
  return page;
}

/** The photos of the rooms a page has to give: the first three of each type. */
const roomPhotosOf = (page: BookingHotelPage) =>
  page.rooms.reduce((sum, room) => sum + Math.min(3, room.photos.length), 0);

/**
 * The photos of the hotels of «Отели турфирмы» from their pages at Booking.com (stage 10, part 69;
 * task 12, items 7, 9–18): the three pages of the probe taken in with a stub of the fetch and of the
 * model; read again — nothing twice, nothing fetched again; a type gone, a hidden photo, a file not
 * kept, the folder full, a page that is no hotel's; which hotels are read, and which lose their
 * photos. A database of its own, migrated; the files in a folder of their own.
 */
describe('the photos of the hotels from Booking.com', () => {
  const dubai = sample('01-ae');
  const belek = sample('08-tr');
  const phuQuoc = sample('10-vn');
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let mediaDir: string;
  let kompas: string;
  let values: Partial<Record<SettingKey, unknown>>;
  let labels: (HotelPhotoLabel | 'unavailable' | 'failed')[];
  let asked: number;
  let fetched: string[];
  let fetchPhoto: (url: string) => Promise<Uint8Array>;
  let ingest: BookingPhotosIngest;
  let hotels: BookingPhotoHotels;

  const settings = {
    get: (key: SettingKey) => Promise.resolve(key in values ? values[key] : SETTINGS[key].default),
  } as unknown as Pick<SettingsService, 'get'>;
  /** Runs once while the model looks at a photo (stage 10, part 72: a manager's change meanwhile). */
  let whileLabelling: (() => Promise<void>) | undefined;
  const labeler: HotelPhotoLabeler = {
    label: async () => {
      asked += 1;
      const meanwhile = whileLabelling;
      whileLabelling = undefined;
      await meanwhile?.();
      return labels.shift() ?? 'failed';
    },
  };
  const logger = { info: () => undefined, warn: () => undefined };
  /** The manager of the changes (stage 10, part 72): the store logs its id only. */
  const manager = { id: '01923d4e-0000-7000-8000-000000000072' } as Manager;
  const files = async (hotelId: string) =>
    (await readdir(join(mediaDir, 'hotels', hotelId)).catch(() => [])).length;
  const photosOf = (hotelId: string) =>
    db.select().from(priorityHotelPhotos).where(eq(priorityHotelPhotos.hotelId, hotelId));
  const hotel = async (values: Partial<typeof priorityHotels.$inferInsert> & { name: string }) =>
    (
      await db
        .insert(priorityHotels)
        .values({ country: 'ОАЭ', ...values })
        .returning({ id: priorityHotels.id })
    )[0]!.id;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = createPool(loadConfig({ DATABASE_URL: database.url }), 'amin-test', () => undefined);
    db = createDb(pool);
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-booking-photos-'));
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    const priority = new PriorityHotels(db);
    // Stage 10, part 78: the pages are those the block of the reading counts (BookingLinkHotels).
    const links = new BookingLinkHotels(
      db,
      priority,
      new HotelMatches(db, { list: () => Promise.resolve([]) }, logger),
      { enqueue: () => Promise.resolve(null) },
      settings as unknown as Pick<SettingsService, 'get' | 'current'>,
      logger,
    );
    hotels = new BookingPhotoHotels(db, priority, links, settings);
    ingest = new BookingPhotosIngest(
      db,
      new LocalFileStorage(mediaDir),
      labeler,
      hotels,
      settings,
      logger,
    );
  });

  afterAll(async () => {
    await pool.end();
    await rm(mediaDir, { recursive: true, force: true });
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  beforeEach(() => {
    values = {};
    labels = [];
    asked = 0;
    whileLabelling = undefined;
    fetched = [];
    fetchPhoto = (url) => {
      fetched.push(url);
      return Promise.resolve(jpeg());
    };
  });

  const take = (hotelId: string, page: BookingPage, now = new Date()) =>
    ingest.ingest(
      hotelId,
      'https://www.booking.com/hotel/ae/test.ru.html',
      page,
      (url) => fetchPhoto(url),
      { now },
    );

  it('takes in the three pages of the probe: every type of room with three photos, the general ones within the limits of their kinds, a model only while a kind has room', async () => {
    for (const [name, page, types] of [
      ['Stella Probe', dubai, 7],
      ['Cullinan Probe', belek, 15],
      ['Movenpick Probe', phuQuoc, 13],
    ] as const) {
      const id = await hotel({ name });
      const picked = pickBookingGallery(page.gallery);
      labels = picked.unknown.map(() => ({ kind: 'kids', caption: 'Детский клуб' }));
      const result = await take(id, page);
      expect(result).toMatchObject({ outcome: 'ok', rooms: types, roomsGone: 0, reused: 0 });
      expect(result.roomPhotos).toBe(roomPhotosOf(page));
      // The model is asked only of those without a caption, and only while a kind has room.
      expect(asked).toBeLessThanOrEqual(picked.unknown.length);
      expect(result.asked).toBe(asked);
      const rooms = await db
        .select()
        .from(priorityHotelRooms)
        .where(eq(priorityHotelRooms.hotelId, id));
      expect(rooms).toHaveLength(types);
      const photos = await photosOf(id);
      for (const room of rooms) {
        const own = photos.filter((photo) => photo.roomId === room.id);
        expect(own.length).toBeLessThanOrEqual(3);
        expect(own.every((photo) => photo.kind === 'room' && photo.caption === room.name)).toBe(
          true,
        );
      }
      const general = photos.filter((photo) => photo.roomId === null);
      for (const kind of BOOKING_PHOTO_KINDS) {
        expect(general.filter((photo) => photo.kind === kind).length).toBeLessThanOrEqual(
          BOOKING_PHOTO_LIMITS[kind],
        );
      }
      expect(general.length).toBeGreaterThanOrEqual(picked.kept.length);
      // The caption for the customer is the kind's; Booking's stays as the source.
      for (const photo of general) {
        expect(photo.caption).not.toContain(page.name!);
        expect(photo.source).toBe('booking');
        expect(photo.sourceUrl).toMatch(/^https:\/\/cf\.bstatic\.com\//u);
      }
      expect(await files(id)).toBe(photos.length);
      expect(photos.every((photo) => photo.size === jpeg().length)).toBe(true);
      const [read] = await db
        .select()
        .from(priorityHotelReads)
        .where(eq(priorityHotelReads.hotelId, id));
      expect(read).toMatchObject({ outcome: 'ok' });
      expect(read!.nextAt.getTime() - read!.attemptedAt.getTime()).toBe(90 * DAY_MS);
      asked = 0;
    }
  });

  it('reads a page again without a photo twice and fetches nothing kept; a type gone goes with its files', async () => {
    const id = await hotel({ name: 'Phu Quoc Again' });
    await take(id, phuQuoc);
    const before = await photosOf(id);
    fetched = [];
    const again = await take(id, phuQuoc);
    expect(fetched).toEqual([]);
    expect(asked).toBe(0);
    expect(again).toMatchObject({ fetched: 0, reused: before.length, removed: 0 });
    expect((await photosOf(id)).map((photo) => photo.id).sort()).toEqual(
      before.map((photo) => photo.id).sort(),
    );

    // The last type of room is gone from the page.
    const shorter = { ...phuQuoc, rooms: phuQuoc.rooms.slice(0, -1) };
    const last = phuQuoc.rooms.at(-1)!;
    const result = await take(id, shorter);
    expect(result).toMatchObject({ rooms: 12, roomsGone: 1, fetched: 0 });
    expect(result.removed).toBe(Math.min(3, last.photos.length));
    const after = await photosOf(id);
    expect(after).toHaveLength(before.length - result.removed);
    expect(await files(id)).toBe(after.length);
    expect(
      await db
        .select()
        .from(priorityHotelRooms)
        .where(and(eq(priorityHotelRooms.hotelId, id), eq(priorityHotelRooms.bookingId, last.id))),
    ).toEqual([]);
  });

  it('keeps a hidden photo hidden and never makes it anew: the next one takes its place; the agency’s own photos stay', async () => {
    const id = await hotel({ name: 'Hidden Probe' });
    await take(id, dubai);
    const [own] = await db
      .insert(priorityHotelPhotos)
      .values({ hotelId: id, kind: 'hotel', storageKey: `hotels/${id}/own`, size: 5 })
      .returning();
    const [room] = await db
      .select()
      .from(priorityHotelRooms)
      .where(
        and(
          eq(priorityHotelRooms.hotelId, id),
          eq(priorityHotelRooms.bookingId, dubai.rooms[0]!.id),
        ),
      );
    const first = dubai.rooms[0]!.photos[0]!;
    await db
      .update(priorityHotelPhotos)
      .set({ hidden: true })
      .where(
        and(
          eq(priorityHotelPhotos.roomId, room!.id),
          eq(priorityHotelPhotos.bookingPhotoId, first.id),
        ),
      );
    const [general] = await db
      .select()
      .from(priorityHotelPhotos)
      .where(
        and(
          eq(priorityHotelPhotos.hotelId, id),
          isNull(priorityHotelPhotos.roomId),
          eq(priorityHotelPhotos.source, 'booking'),
        ),
      )
      .limit(1);
    await db
      .update(priorityHotelPhotos)
      .set({ hidden: true })
      .where(eq(priorityHotelPhotos.id, general!.id));

    fetched = [];
    await take(id, dubai);
    const roomPhotos = await db
      .select()
      .from(priorityHotelPhotos)
      .where(eq(priorityHotelPhotos.roomId, room!.id));
    expect(roomPhotos.filter((photo) => photo.hidden).map((photo) => photo.bookingPhotoId)).toEqual(
      [first.id],
    );
    // The fourth photo of the type takes the place of the hidden first one.
    expect(
      roomPhotos
        .filter((photo) => !photo.hidden)
        .map((photo) => photo.bookingPhotoId)
        .sort(),
    ).toEqual(
      dubai.rooms[0]!.photos.slice(1, 4)
        .map((photo) => photo.id)
        .sort(),
    );
    expect(fetched).toContain(dubai.rooms[0]!.photos[3]!.url);
    expect(fetched).not.toContain(first.url);
    const kept = await photosOf(id);
    expect(kept.find((photo) => photo.id === general!.id)?.hidden).toBe(true);
    expect(kept.filter((photo) => photo.bookingPhotoId === general!.bookingPhotoId)).toHaveLength(
      1,
    );
    expect(kept.find((photo) => photo.id === own!.id)).toMatchObject({ source: 'own' });
  });

  it('leaves a photo a manager changed as the manager set it when the page is read again: its kind, caption, place and type of room (stage 10, part 72)', async () => {
    const id = await hotel({ name: 'Edited Probe' });
    await take(id, dubai);
    const store = new HotelPhotosStore(
      db,
      new LocalFileStorage(mediaDir),
      new PriorityHotels(db),
      logger as never,
    );
    const rooms = await db
      .select()
      .from(priorityHotelRooms)
      .where(eq(priorityHotelRooms.hotelId, id))
      .orderBy(asc(priorityHotelRooms.position));
    const [first, second] = rooms;
    const before = await photosOf(id);
    const general = before.filter((photo) => photo.roomId === null);
    const firstRoom = before
      .filter((photo) => photo.roomId === first!.id)
      .sort((one, other) => one.position - other.position);
    // A general photo is another kind with the manager's caption; another goes to the second type.
    const [relabelled, moved] = general;
    await store.change(manager, id, relabelled!.id, { kind: 'bar', caption: 'Лобби-бар' });
    await store.change(manager, id, moved!.id, {
      kind: 'room',
      caption: 'Вид из номера',
      roomId: second!.id,
    });
    // A photo of the first type becomes a general one; the other two of the type change places.
    const [out, ...rest] = firstRoom;
    await store.change(manager, id, out!.id, { kind: 'hotel', caption: null, roomId: null });
    await store.order(manager, id, rest.map((photo) => photo.id).reverse());

    fetched = [];
    await take(id, dubai);
    const after = await photosOf(id);
    const byId = new Map(after.map((photo) => [photo.id, photo]));
    expect(byId.get(relabelled!.id)).toMatchObject({
      kind: 'bar',
      caption: 'Лобби-бар',
      roomId: null,
      hidden: false,
    });
    expect(byId.get(moved!.id)).toMatchObject({ kind: 'room', roomId: second!.id });
    expect(byId.get(out!.id)).toMatchObject({ kind: 'hotel', roomId: null });
    const order = after
      .filter((photo) => rest.some((one) => one.id === photo.id))
      .sort((one, other) => one.position - other.position)
      .map((photo) => photo.id);
    expect(order).toEqual(rest.map((photo) => photo.id).reverse());
    // Nothing a manager changed is made anew where it was (Booking gives some photos to two types).
    for (const photo of [relabelled!, moved!, out!]) {
      const copies = (rows: typeof before) =>
        rows.filter((one) => one.bookingPhotoId === photo.bookingPhotoId).length;
      expect(copies(after)).toBe(copies(before));
    }
    // The first type takes the next photo of Booking's order in the place of the one gone out.
    expect(fetched).toContain(dubai.rooms[0]!.photos[3]!.url);
    expect(after.filter((photo) => photo.roomId === first!.id)).toHaveLength(3);
    // The manager's photos take the places of their kind and type: within the limits still.
    expect(after.filter((photo) => photo.roomId === second!.id)).toHaveLength(3);
    for (const kind of BOOKING_PHOTO_KINDS) {
      expect(
        after.filter((photo) => photo.roomId === null && photo.kind === kind).length,
      ).toBeLessThanOrEqual(BOOKING_PHOTO_LIMITS[kind]);
    }
    expect(after.every((photo) => photo.source === 'booking')).toBe(true);
    expect(await files(id)).toBe(after.length);
  });

  it('keeps a photo a manager changes while the page of its hotel is read again (stage 10, part 72)', async () => {
    const id = await hotel({ name: 'Meanwhile Probe' });
    await take(id, dubai);
    const store = new HotelPhotosStore(
      db,
      new LocalFileStorage(mediaDir),
      new PriorityHotels(db),
      logger as never,
    );
    const [target] = (await photosOf(id)).filter((photo) => photo.roomId === null);
    // Read again: the gallery has one new photo without a caption — the model looks at it, and
    // meanwhile a manager captions a general photo the read no longer chooses.
    whileLabelling = async () => {
      await store.change(manager, id, target!.id, {
        kind: target!.kind,
        caption: 'Подпись менеджера',
      });
    };
    await take(id, {
      ...dubai,
      gallery: [
        {
          id: 990_000_001,
          url: 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/990000001.jpg?k=meanwhile',
          caption: null,
          ofRoom: false,
        },
      ],
    });
    expect(whileLabelling).toBeUndefined();
    expect((await photosOf(id)).find((photo) => photo.id === target!.id)).toMatchObject({
      caption: 'Подпись менеджера',
    });
    expect(await files(id)).toBe((await photosOf(id)).length);
  });

  it('counts a night as read only when a page was opened: good or bad, not idle nor without a browser (stage 10, part 72)', async () => {
    const nights = new BookingPhotoNights(db);
    await db.delete(bookingPhotoNights);
    const at = new Date();
    const put = (verdict: 'idle' | 'good' | 'bad' | 'no_browser') =>
      db.insert(bookingPhotoNights).values({ startedAt: at, finishedAt: at, verdict });
    await put('idle');
    await put('no_browser');
    expect(await nights.hadBrowser()).toBe(false);
    await put('good');
    expect(await nights.hadBrowser()).toBe(true);
    await db.delete(bookingPhotoNights);
    await put('bad');
    expect(await nights.hadBrowser()).toBe(true);
    await db.delete(bookingPhotoNights);
  });

  it('keeps no file that is no JPEG, is larger than the limits or did not come; none past the limit of the folder', async () => {
    const id = await hotel({ name: 'Files Probe' });
    const [first, second] = [
      dubai.rooms[0]!,
      // A type that shares none of its first photos with the first type.
      dubai.rooms.find(
        (room) =>
          !room.photos
            .slice(0, 3)
            .some((photo) => dubai.rooms[0]!.photos.slice(0, 3).some((one) => one.id === photo.id)),
      )!,
    ];
    const [noJpeg, tooWide, failing] = first.photos.map((photo) => photo.url);
    const tooHeavy = second.photos[0]!.url;
    fetchPhoto = (url) => {
      fetched.push(url);
      if (url === noJpeg) return Promise.resolve(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
      if (url === tooWide) return Promise.resolve(jpeg(2000, 1000));
      if (url === tooHeavy) return Promise.resolve(jpeg(1024, 768, 410 * 1024));
      if (url === failing) return Promise.reject(new Error('socket hang up'));
      return Promise.resolve(jpeg());
    };
    const result = await take(id, { ...dubai, rooms: [first, second], gallery: [] });
    expect(result.skipped).toEqual({ not_jpeg: 1, too_large: 2, fetch: 1 });
    expect(result.roomPhotos).toBe(2);
    expect(await photosOf(id)).toHaveLength(2);
    expect(await files(id)).toBe(2);
  });

  it('tries a photo that did not come again in 7 days, not 90, and fetches only that one next time', async () => {
    const id = await hotel({ name: 'Retry Probe' });
    const room = dubai.rooms[0]!;
    const page = { ...dubai, rooms: [room], gallery: [] };
    const missing = room.photos[1]!.url;
    fetchPhoto = (url) => {
      fetched.push(url);
      return url === missing
        ? Promise.reject(new Error('socket hang up'))
        : Promise.resolve(jpeg());
    };
    const result = await take(id, page);
    expect(result).toMatchObject({ outcome: 'ok', skipped: { fetch: 1 } });
    const [read] = await db
      .select()
      .from(priorityHotelReads)
      .where(eq(priorityHotelReads.hotelId, id));
    expect(read).toMatchObject({ outcome: 'ok' });
    expect(read!.nextAt.getTime() - read!.attemptedAt.getTime()).toBe(7 * DAY_MS);
    fetchPhoto = (url) => {
      fetched.push(url);
      return Promise.resolve(jpeg());
    };
    fetched = [];
    await take(id, page);
    expect(fetched).toEqual([missing]);
    expect(await photosOf(id)).toHaveLength(Math.min(3, room.photos.length));
    const [again] = await db
      .select()
      .from(priorityHotelReads)
      .where(eq(priorityHotelReads.hotelId, id));
    expect(again!.nextAt.getTime() - again!.attemptedAt.getTime()).toBe(90 * DAY_MS);
  });

  it('records no read when the night is stopped in the middle of a hotel', async () => {
    const id = await hotel({ name: 'Abort Probe' });
    const controller = new AbortController();
    controller.abort(new Error('the night is over'));
    fetchPhoto = (url) => {
      fetched.push(url);
      return Promise.reject(controller.signal.reason as Error);
    };
    await expect(
      ingest.ingest(
        id,
        'https://www.booking.com/hotel/ae/test.ru.html',
        { ...dubai, rooms: [dubai.rooms[0]!], gallery: [] },
        (url) => fetchPhoto(url),
        { signal: controller.signal },
      ),
    ).rejects.toThrow('the night is over');
    expect(
      await db.select().from(priorityHotelReads).where(eq(priorityHotelReads.hotelId, id)),
    ).toEqual([]);
    expect(await photosOf(id)).toEqual([]);
    expect(await files(id)).toBe(0);
  });

  it('leaves what is kept when the page gives no types of rooms or no gallery (item 10)', async () => {
    const id = await hotel({ name: 'Partial Probe' });
    await take(id, phuQuoc);
    const before = await photosOf(id);
    const roomRows = await db
      .select()
      .from(priorityHotelRooms)
      .where(eq(priorityHotelRooms.hotelId, id));
    expect(before.some((photo) => photo.roomId !== null)).toBe(true);
    const noRooms = await take(id, { ...phuQuoc, rooms: [] });
    expect(noRooms).toMatchObject({ outcome: 'ok', roomsGone: 0, removed: 0 });
    expect(
      await db.select().from(priorityHotelRooms).where(eq(priorityHotelRooms.hotelId, id)),
    ).toHaveLength(roomRows.length);
    expect(await photosOf(id)).toHaveLength(before.length);
    expect(await files(id)).toBe(before.length);
    const noGallery = await take(id, { ...phuQuoc, gallery: [] });
    expect(noGallery).toMatchObject({ outcome: 'ok', removed: 0 });
    expect(await photosOf(id)).toHaveLength(before.length);
    expect(await files(id)).toBe(before.length);
  });

  it('fetches only an address of the photos of Booking.com; any other is skipped for good', async () => {
    const id = await hotel({ name: 'Address Probe' });
    const photo = { ...dubai.gallery[0]!, url: 'https://evil.example/x.jpg' };
    const result = await take(id, { ...dubai, rooms: [], gallery: [photo] });
    expect(fetched).toEqual([]);
    expect(result.skipped).toEqual({ address: 1 });
    const [read] = await db
      .select()
      .from(priorityHotelReads)
      .where(eq(priorityHotelReads.hotelId, id));
    expect(read!.nextAt.getTime() - read!.attemptedAt.getTime()).toBe(90 * DAY_MS);
  });

  it('stops at the limit of the folder', async () => {
    const id = await hotel({ name: 'Folder Probe' });
    const used = (await ingest.folder()).usedBytes;
    // Room for five more files.
    values = { 'hotels.bookingPhotoFolderMb': (used + 5 * jpeg().length) / (1024 * 1024) };
    const result = await take(id, belek);
    expect(result.folderFull).toBe(true);
    expect(await photosOf(id)).toHaveLength(5);
    expect(result.skipped.folder).toBeGreaterThan(0);
    expect((await ingest.folder()).alert).toBe(true);
  });

  it('touches nothing kept when the page asks for a check or is no page of a hotel: tried again in 7 days', async () => {
    const id = await hotel({ name: 'Check Probe' });
    await take(id, phuQuoc);
    const before = await photosOf(id);
    const now = new Date();
    const pages: [BookingPage, 'check' | 'unknown'][] = [
      [{ state: 'check' }, 'check'],
      [{ state: 'unknown' }, 'unknown'],
      [{ ...phuQuoc, rooms: [], gallery: [] }, 'unknown'],
    ];
    for (const [page, outcome] of pages) {
      expect((await take(id, page, now)).outcome).toBe(outcome);
      const [read] = await db
        .select()
        .from(priorityHotelReads)
        .where(eq(priorityHotelReads.hotelId, id));
      expect(read).toMatchObject({ outcome });
      expect(read!.nextAt.getTime() - now.getTime()).toBe(7 * DAY_MS);
      expect(read!.readAt).not.toBeNull();
    }
    expect(await photosOf(id)).toHaveLength(before.length);
    await ingest.failed(id, 'https://www.booking.com/hotel/vn/x.ru.html', 'failed', now);
    expect(
      (await db.select().from(priorityHotelReads).where(eq(priorityHotelReads.hotelId, id)))[0],
    ).toMatchObject({ outcome: 'failed', pageUrl: 'https://www.booking.com/hotel/vn/x.ru.html' });
  });

  describe('which hotels are read and which lose their photos', () => {
    const link = (
      name: string,
      url: string | null,
      options: Partial<typeof hotelLinks.$inferInsert> = {},
    ) => ({
      supplierId: kompas,
      externalId: `link-${name}-${Math.random()}`,
      name,
      country: 'ОАЭ',
      bookingUrl: url,
      bookingStatus: url === null ? ('pending' as const) : ('found' as const),
      ...options,
    });

    it('reads the switched-on hotels of the countries with a link at Booking.com, never read first, then the oldest; not a chain, not without a link, not before their time', async () => {
      const now = new Date();
      const never = await hotel({ name: 'Qwarzite Never Resort' });
      const old = await hotel({ name: 'Qwarzite Old Resort' });
      const older = await hotel({ name: 'Qwarzite Older Resort' });
      const fresh = await hotel({ name: 'Qwarzite Fresh Resort' });
      await hotel({ name: 'Qwarzite Nolink Resort' });
      await hotel({ name: 'Qwarzite Off Resort', active: false });
      await hotel({ name: 'Qwarzite Egypt Resort', country: 'Египет' });
      await hotel({ name: 'QWARZITE', kind: 'chain' });
      const manual = await hotel({ name: 'Qwarzite Manual Resort' });
      await db.insert(hotelLinks).values([
        link('Qwarzite Never Resort 5*', 'https://www.booking.com/hotel/ae/never.en-gb.html?aid=1'),
        link('Qwarzite Old Resort', 'https://www.booking.com/hotel/ae/old.html'),
        link('Qwarzite Older Resort', 'https://www.booking.com/hotel/ae/older.html'),
        link('Qwarzite Fresh Resort', 'https://www.booking.com/hotel/ae/fresh.html'),
        link('Qwarzite Nolink Resort', null),
        link('Qwarzite Off Resort', 'https://www.booking.com/hotel/ae/off.html'),
        link('Qwarzite Egypt Resort', 'https://www.booking.com/hotel/eg/egypt.html', {
          country: 'Египет',
        }),
        link('Qwarzite Chain Member Hotel', 'https://www.booking.com/hotel/ae/member.html'),
        link('Qwarzite Manual Resort', 'https://www.booking.com/hotel/ae/manual-found.html', {
          bookingCheckedAt: now,
        }),
        link('Qwarzite Manual Resort', 'https://www.booking.com/hotel/ae/manual.html', {
          bookingStatus: 'manual',
          bookingCheckedAt: new Date(now.getTime() - DAY_MS),
        }),
      ]);
      const read = (hotelId: string, attempted: number, next: number) => ({
        hotelId,
        pageUrl: 'https://www.booking.com/hotel/ae/x.ru.html',
        outcome: 'ok' as const,
        attemptedAt: new Date(now.getTime() - attempted * DAY_MS),
        nextAt: new Date(now.getTime() + next * DAY_MS),
      });
      await db
        .insert(priorityHotelReads)
        .values([read(old, 95, -5), read(older, 100, -10), read(fresh, 10, 80)]);
      values = { 'hotels.bookingPhotoCountries': { countries: 'ОАЭ, Таиланд' } };

      const due = (await hotels.due(now)).filter((one) => one.name.startsWith('Qwarzite'));
      expect(due.map((one) => [one.name, one.pageUrl])).toEqual([
        ['Qwarzite Manual Resort', 'https://www.booking.com/hotel/ae/manual.ru.html'],
        ['Qwarzite Never Resort', 'https://www.booking.com/hotel/ae/never.ru.html'],
        ['Qwarzite Older Resort', 'https://www.booking.com/hotel/ae/older.ru.html'],
        ['Qwarzite Old Resort', 'https://www.booking.com/hotel/ae/old.ru.html'],
      ]);
      expect(due[1]).toMatchObject({ hotelId: never, country: 'ОАЭ', attemptedAt: null });
      expect(due.map((one) => one.hotelId)).toContain(manual);

      values = {
        'hotels.bookingPhotoCountries': { countries: 'ОАЭ' },
        'hotels.bookingPhotoNightly': 1,
      };
      expect(await hotels.due(now)).toHaveLength(1);
      // Part 70: how many are due, whatever the limit of a night and the switch.
      const waiting = await hotels.waiting(now);
      expect(waiting).toBeGreaterThanOrEqual(4);
      values = { 'hotels.bookingPhotos': false };
      expect(await hotels.due(now)).toEqual([]);
      expect(await hotels.waiting(now)).toBe(waiting);
      values = { 'hotels.bookingPhotoCountries': { countries: 'Таиланд' } };
      expect((await hotels.due(now)).filter((one) => one.name.startsWith('Qwarzite'))).toEqual([]);
    });

    it('deletes the photos of Booking.com of a hotel switched off or of a country no more read and not shown for 90 days, with their files; the agency’s own stay', async () => {
      const now = new Date();
      const off = await hotel({ name: 'Sweepia Off Hotel', active: false });
      const shown = await hotel({ name: 'Sweepia Shown Hotel', active: false });
      const thai = await hotel({ name: 'Sweepia Thai Hotel', country: 'Таиланд' });
      const kept = await hotel({ name: 'Sweepia Kept Hotel' });
      for (const id of [off, shown, thai, kept]) await take(id, phuQuoc);
      await db.insert(priorityHotelPhotos).values({
        hotelId: off,
        kind: 'hotel',
        storageKey: `hotels/${off}/own`,
        size: 5,
      });
      await db
        .insert(hotelLinks)
        .values([
          link('Sweepia Shown Hotel', null, { shownAt: new Date(now.getTime() - 10 * DAY_MS) }),
          link('Sweepia Off Hotel', null, { shownAt: new Date(now.getTime() - 100 * DAY_MS) }),
        ]);
      values = { 'hotels.bookingPhotoCountries': { countries: 'ОАЭ' } };

      expect((await hotels.stale(now)).sort()).toEqual([off, thai].sort());
      const swept = await ingest.sweep(now);
      expect(swept.hotels).toBe(2);
      expect(await photosOf(off)).toEqual([
        expect.objectContaining({ source: 'own', storageKey: `hotels/${off}/own` }),
      ]);
      expect(await photosOf(thai)).toEqual([]);
      expect(await files(thai)).toBe(0);
      expect(
        await db
          .select()
          .from(priorityHotelRooms)
          .where(inArray(priorityHotelRooms.hotelId, [off, thai])),
      ).toEqual([]);
      expect(
        await db
          .select()
          .from(priorityHotelReads)
          .where(inArray(priorityHotelReads.hotelId, [off, thai])),
      ).toEqual([]);
      expect((await photosOf(shown)).length).toBeGreaterThan(0);
      expect((await photosOf(kept)).length).toBeGreaterThan(0);
      expect(await hotels.stale(now)).toEqual([]);
    });
  });

  it('asks the model of the descriptions of a photo: a pass of its own in the daily limit of the AI; none without a key or past the limit', async () => {
    const model = new ScriptedModelClient([
      modelText('{"kind":"beach","caption":"Песчаный пляж у отеля"}'),
      new ModelError('quota_exceeded'),
    ]);
    const look = new OpenAiHotelPhotoLabeler(db, model, new AiRunLog(db), settings, logger);
    expect(await look.label(jpeg())).toEqual({ kind: 'beach', caption: 'Песчаный пляж у отеля' });
    expect(await look.label(jpeg())).toBe('unavailable');
    const runs = await db
      .select({ source: aiRuns.source, status: aiRuns.status, cost: aiRuns.costUsd })
      .from(aiRuns)
      .where(eq(aiRuns.source, 'hotel_photo'))
      .orderBy(aiRuns.id);
    expect(runs).toEqual([
      { source: 'hotel_photo', status: 'replied', cost: expect.any(Number) as number },
      { source: 'hotel_photo', status: 'failed', cost: 0 },
    ]);
    expect(runs[0]!.cost).toBeGreaterThan(0);
    values = { 'ai.dailyBudgetUsd': 0 };
    expect(await look.label(jpeg())).toBe('unavailable');
    const keyless = new OpenAiHotelPhotoLabeler(
      db,
      new NoKeyModelClient(),
      new AiRunLog(db),
      settings,
      logger,
    );
    values = {};
    expect(await keyless.label(jpeg())).toBe('unavailable');
    expect(model.remaining).toBe(0);
  });
});
