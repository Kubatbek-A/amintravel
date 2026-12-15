import { SETTINGS, type SettingKey } from '@amin/contracts';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  hotelLinks,
  hotelMatches,
  priorityHotelPhotos,
  priorityHotelReads,
  priorityHotels,
  supplierCountries,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import {
  BOOKING_LINKS_PRIORITY,
  BOOKING_LINKS_READ_DELAY_SECONDS,
  BookingLinkHotels,
} from '../src/priority-hotels/booking-link-hotels.js';
import {
  BOOKING_PHOTOS_KEEP_DAYS,
  BookingPhotoHotels,
} from '../src/priority-hotels/booking-photo-hotels.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { BOOKING_PHOTOS_KEY, BOOKING_PHOTOS_QUEUE, HOTEL_LINK_QUEUE } from '../src/queue/queues.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/**
 * The search of the pages at Booking.com of the hotels of «Отели турфирмы» (stage 10, part 76 — the
 * owner, 2026-12-08: «Да, подними до 400. Сделай все сразу»): every switched-on hotel of the countries
 * read without a page, shown to a customer or not, searched once, by a hotel of the catalogs it matches
 * by name; the reading of the photos finds the page then.
 */
describe('the search of the pages at Booking.com of the hotels of the list', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let kompas: string;
  let crystal: string;
  let values: Partial<Record<SettingKey, unknown>>;
  let sent: { queue: string; data: object; options: Record<string, unknown> }[];
  /** The keys of the jobs waiting in the queue: a second job of one is not put (`exclusive`). */
  let waiting: Set<string>;
  let links: BookingLinkHotels;
  let reading: BookingPhotoHotels;
  const ids: Record<string, string> = {};

  const valueOf = (key: SettingKey) =>
    Promise.resolve(key in values ? values[key] : SETTINGS[key].default);
  const settings = { get: valueOf, current: valueOf } as unknown as Pick<
    SettingsService,
    'get' | 'current'
  >;
  const queue = {
    enqueue: (definition: { name: string }, data: object, options: Record<string, unknown>) => {
      const key = `${definition.name}|${String(options.singletonKey)}`;
      if (waiting.has(key)) return Promise.resolve(null);
      waiting.add(key);
      sent.push({ queue: definition.name, data, options });
      return Promise.resolve(`job-${sent.length}`);
    },
  };
  const logger = { info: () => undefined, warn: () => undefined };
  const searchesSent = () =>
    sent
      .filter((one) => one.queue === HOTEL_LINK_QUEUE)
      .map((one) => `${String(one.options.singletonKey)}`);
  const rowOf = async (supplierId: string, externalId: string) =>
    (
      await db
        .select()
        .from(hotelLinks)
        .where(and(eq(hotelLinks.supplierId, supplierId), eq(hotelLinks.externalId, externalId)))
    )[0];

  beforeAll(async () => {
    // A country of its own: the migrations bring the agency's list of the real ones.
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = createPool(loadConfig({ DATABASE_URL: database.url }), 'amin-test', () => undefined);
    db = createDb(pool);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    kompas = rows.find((row) => row.code === 'kompas')!.id;
    crystal = rows.find((row) => row.code === 'crystalbay')!.id;
    const priority = new PriorityHotels(db);
    links = new BookingLinkHotels(
      db,
      priority,
      new HotelMatches(db, { list: () => Promise.resolve([]) }, logger),
      queue,
      settings,
      logger,
    );
    reading = new BookingPhotoHotels(db, priority, links, settings);

    await db.insert(supplierCountries).values([
      { supplierId: kompas, externalId: '20', name: 'Атлантида', latinName: 'Atlantis' },
      { supplierId: kompas, externalId: '30', name: 'Египет', latinName: 'Egypt' },
      // Another name of the same country at Crystal Bay: the same country by its Latin name.
      {
        supplierId: crystal,
        externalId: '200',
        name: 'Республика Атлантида',
        latinName: 'Atlantis',
      },
      // Stage 10, part 78: a country of its own for the hotels linked through the catalogs only.
      { supplierId: kompas, externalId: '40', name: 'Борея', latinName: 'Borea' },
      { supplierId: crystal, externalId: '400', name: 'Борея', latinName: 'Borea' },
    ]);
    const catalog = (supplierId: string, externalId: string, name: string, country = '20') => ({
      supplierId,
      externalId,
      countryExternalId: country,
      resortExternalId: '1',
      name,
    });
    await db.insert(supplierHotels).values([
      catalog(kompas, '1', 'Alphora Marina Resort 5*'),
      catalog(kompas, '2', 'Alphora Marina'),
      catalog(kompas, '5', 'Deltaro Sands'),
      catalog(kompas, '7', 'Zetanna Garden Resort'),
      catalog(crystal, '9', 'Zetanna Garden Hotel', '200'),
      catalog(crystal, '11', 'Etanova Lagoon', '200'),
      catalog(kompas, '12', 'Iotara Inactive'),
      catalog(kompas, '13', 'Kappira Egypt', '30'),
      catalog(kompas, '14', 'Thetrix Rejected'),
      { ...catalog(kompas, '15', 'Epsiloma Nowhere'), active: false },
      // Part 78: hotels of Crystal Bay matching the list by name, paired with hotels of Kompas
      // named otherwise (the matcher does not find those names).
      catalog(crystal, '16', 'Lambdora Coast Hotel', '400'),
      catalog(kompas, '17', 'Лямбдора Кост', '40'),
      catalog(crystal, '19', 'Mutara Springs Resort', '400'),
      catalog(kompas, '18', 'Мутара Спрингс', '40'),
    ]);
    // The hotel of Crystal Bay paired with the one of Kompas (HotelMatches).
    await db.insert(hotelMatches).values([
      {
        supplierId: crystal,
        externalId: '9',
        twinSupplierId: kompas,
        twinExternalId: '7',
        score: 0.95,
      },
      {
        supplierId: crystal,
        externalId: '16',
        twinSupplierId: kompas,
        twinExternalId: '17',
        score: 0.95,
      },
      {
        supplierId: crystal,
        externalId: '19',
        twinSupplierId: kompas,
        twinExternalId: '18',
        score: 0.95,
      },
    ]);
    const list: [string, string, Partial<typeof priorityHotels.$inferInsert>][] = [
      ['alphora', 'Alphora Marina Resort', {}],
      ['alphoraChain', 'ALPHORA', { kind: 'chain' }],
      ['betrix', 'Betrix Palace', {}],
      ['gamyra', 'Gamyra Bay Hotel', {}],
      ['deltaro', 'Deltaro Sands', {}],
      ['epsiloma', 'Epsiloma Nowhere', {}],
      ['zetanna', 'Zetanna Garden', {}],
      ['etanova', 'Etanova Lagoon', { aliases: ['Etanova Lagoon Resort'] }],
      ['iotara', 'Iotara Inactive', { active: false }],
      ['kappira', 'Kappira Egypt', { country: 'Египет' }],
      ['thetrix', 'Thetrix Rejected', {}],
      ['lambdora', 'Lambdora Coast', { country: 'Борея' }],
      ['mutara', 'Mutara Springs', { country: 'Борея' }],
      ['nuvola', 'Nuvola Bay', { country: 'Борея' }],
    ];
    for (const [key, name, extra] of list) {
      const [row] = await db
        .insert(priorityHotels)
        .values({ country: 'Атлантида', name, ...extra })
        .returning({ id: priorityHotels.id });
      ids[key] = row!.id;
    }
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  beforeEach(async () => {
    values = {
      'hotels.bookingPhotoCountries': { countries: 'Атлантида' },
      // Stage 10, part 108: the requests to Booking.com on, as before it.
      'hotels.bookingRequests': true,
    };
    sent = [];
    waiting = new Set();
    await db.delete(hotelLinks);
    await db.insert(hotelLinks).values([
      // Searched before and found: the reading has its page.
      {
        supplierId: kompas,
        externalId: '3',
        name: 'Betrix Palace',
        country: 'Атлантида',
        bookingStatus: 'found',
        bookingUrl: 'https://www.booking.com/hotel/ae/betrix.html',
      },
      // Searched before, nothing found: not again.
      {
        supplierId: kompas,
        externalId: '4',
        name: 'Gamyra Bay Hotel',
        country: 'Атлантида',
        bookingStatus: 'none',
      },
      // Shown to a customer, its search stopped by the daily limit: searched again.
      {
        supplierId: crystal,
        externalId: '40',
        name: 'Deltaro Sands 4*',
        country: 'Атлантида',
        bookingStatus: 'pending',
      },
      // Searched and refused, under another name and without a country: by the hotel of the catalog.
      {
        supplierId: kompas,
        externalId: '14',
        name: 'Something Else',
        bookingStatus: 'rejected',
      },
      // Part 78: the page of a pair at Kompas, without a country and under the name of the list:
      // only the hotel of the catalog leads to it.
      {
        supplierId: kompas,
        externalId: '17',
        name: 'Lambdora Coast',
        bookingStatus: 'found',
        bookingUrl: 'https://www.booking.com/hotel/ae/lambdora.html',
      },
      // With the country, under a name the matcher does not find.
      {
        supplierId: kompas,
        externalId: '18',
        name: 'Мутара Спрингс',
        country: 'Борея',
        bookingStatus: 'found',
        bookingUrl: 'https://www.booking.com/hotel/ae/mutara.html',
      },
      // Found, but no page of a hotel: searched, nothing to read.
      {
        supplierId: kompas,
        externalId: '21',
        name: 'Nuvola Bay',
        country: 'Борея',
        bookingStatus: 'found',
        bookingUrl: 'https://www.booking.com/hotel/index.ru.html',
      },
    ]);
  });

  it('counts the hotels of the list by their pages and writes nothing', async () => {
    expect(await links.counts()).toEqual({
      total: 8,
      linked: 1,
      waiting: 4,
      searched: 2,
      unmatched: 1,
    });
    expect(await db.select().from(hotelLinks)).toHaveLength(7);
    expect(sent).toEqual([]);
  });

  it('searches every hotel of the list without a page once, shown or not: a row for the surest hotel of the catalogs, the one of the pair at Kompas; again and again only while it waits', async () => {
    const done = await links.queueSearches(400);
    expect(done).toEqual({ total: 8, linked: 1, waiting: 4, searched: 2, unmatched: 1, queued: 4 });
    // In the order of the list (by name): Alphora, Deltaro, Etanova, Zetanna.
    expect(searchesSent()).toEqual([
      `${kompas}:1`,
      `${crystal}:40`,
      `${crystal}:11`,
      `${kompas}:7`,
    ]);
    expect(sent[0]!.data).toEqual({ supplierId: kompas, externalId: '1', list: true });
    // After the searches of the hotels shown to the customers and opened by the managers.
    expect(sent[0]!.options).toEqual({
      singletonKey: `${kompas}:1`,
      priority: BOOKING_LINKS_PRIORITY,
    });
    expect(BOOKING_LINKS_PRIORITY).toBeLessThan(0);
    // The surest of two of the same tier — by the key; its name and the country of the catalog.
    expect(await rowOf(kompas, '1')).toMatchObject({
      name: 'Alphora Marina Resort 5*',
      country: 'Атлантида',
      bookingStatus: 'pending',
      shownAt: null,
    });
    expect(await rowOf(kompas, '2')).toBeUndefined();
    // The hotel of Crystal Bay of a pair stands under its twin at Kompas: one row, one search.
    expect(await rowOf(kompas, '7')).toMatchObject({ bookingStatus: 'pending' });
    expect(await rowOf(crystal, '9')).toBeUndefined();
    expect(await rowOf(crystal, '11')).toMatchObject({
      name: 'Etanova Lagoon',
      country: 'Республика Атлантида',
    });
    // A row waiting already is searched, none made beside it.
    expect(await rowOf(kompas, '5')).toBeUndefined();
    // Neither switched off, nor of another country, nor a chain, nor searched before.
    for (const externalId of ['4', '12', '13', '14']) {
      expect((await rowOf(kompas, externalId))?.bookingStatus ?? 'none').not.toBe('pending');
    }
    expect(await db.select().from(hotelLinks)).toHaveLength(10);

    // Again: nothing made twice, the jobs waiting not put twice.
    expect((await links.queueSearches(400)).queued).toBe(4);
    expect(searchesSent()).toHaveLength(4);
    expect(await db.select().from(hotelLinks)).toHaveLength(10);
    // Past the jobs done (a search stopped by the daily limit leaves the row `pending`): put again.
    waiting.clear();
    expect((await links.queueSearches(2)).queued).toBe(2);
    expect(searchesSent().slice(4)).toEqual([`${kompas}:1`, `${crystal}:40`]);

    values['hotels.bookingLinks'] = false;
    expect(await links.queueSearches(400)).toMatchObject({ queued: 0, waiting: 4 });
    expect(searchesSent()).toHaveLength(6);
  });

  it('gives the reading the page found for a row made here; a search that found none is not again', async () => {
    await links.queueSearches(400);
    await db
      .update(hotelLinks)
      .set({ bookingStatus: 'found', bookingUrl: 'https://www.booking.com/hotel/ae/alphora.html' })
      .where(and(eq(hotelLinks.supplierId, kompas), eq(hotelLinks.externalId, '1')));
    await db
      .update(hotelLinks)
      .set({ bookingStatus: 'none' })
      .where(and(eq(hotelLinks.supplierId, crystal), eq(hotelLinks.externalId, '11')));
    expect(await links.counts()).toEqual({
      total: 8,
      linked: 2,
      waiting: 2,
      searched: 3,
      unmatched: 1,
    });
    const due = await reading.due();
    expect(due.map((one) => [one.hotelId, one.pageUrl])).toEqual([
      [ids.alphora, 'https://www.booking.com/hotel/ae/alphora.ru.html'],
      [ids.betrix, 'https://www.booking.com/hotel/ae/betrix.ru.html'],
    ]);
  });

  it('puts the reading of the pages an hour after the searches, once; nothing with the search off or no limit', async () => {
    const run = await links.run();
    expect(run).toMatchObject({ status: 'queued', queued: 4, waiting: 4, reading: 'queued' });
    expect(sent.filter((one) => one.queue === BOOKING_PHOTOS_QUEUE)).toEqual([
      {
        queue: BOOKING_PHOTOS_QUEUE,
        data: {},
        options: { singletonKey: BOOKING_PHOTOS_KEY, startAfter: BOOKING_LINKS_READ_DELAY_SECONDS },
      },
    ]);
    expect(BOOKING_LINKS_READ_DELAY_SECONDS).toBe(3600);
    // A reading waits already: none more.
    expect((await links.run()).reading).toBe('already');

    values['hotels.bookingPhotos'] = false;
    waiting.clear();
    expect(await links.run()).toMatchObject({ status: 'queued', queued: 4, reading: 'off' });

    sent = [];
    for (const setting of [
      { 'hotels.bookingLinks': false },
      { 'hotels.bookingDailyLimit': 0 },
    ] as const) {
      values = { 'hotels.bookingPhotoCountries': { countries: 'Атлантида' }, ...setting };
      expect(await links.run()).toEqual({
        status: 'off',
        total: 8,
        linked: 1,
        waiting: 4,
        searched: 2,
        unmatched: 1,
        queued: 0,
        reading: null,
      });
    }
    expect(sent).toEqual([]);

    // Nothing to search: no reading put.
    values = {
      'hotels.bookingPhotoCountries': { countries: 'Лемурия' },
      'hotels.bookingRequests': true,
    };
    expect(await links.run()).toMatchObject({
      status: 'queued',
      total: 0,
      queued: 0,
      reading: null,
    });
    expect(sent).toEqual([]);
  });

  it('reads the page of a hotel of the list linked only through a hotel of the catalogs and its pair, whatever the country and the name of its row; the numbers of the block and the reading agree (stage 10, part 78)', async () => {
    values['hotels.bookingPhotoCountries'] = { countries: 'Борея' };
    const now = new Date();
    // The page of a pair at Kompas, its row without a country or under another name: linked and
    // read; a link found that is no page of a hotel: searched, neither linked nor read.
    expect(await links.counts()).toEqual({
      total: 3,
      linked: 2,
      waiting: 0,
      searched: 1,
      unmatched: 0,
    });
    const due = await reading.due(now);
    expect(due.map((one) => [one.hotelId, one.pageUrl])).toEqual([
      [ids.lambdora, 'https://www.booking.com/hotel/ae/lambdora.ru.html'],
      [ids.mutara, 'https://www.booking.com/hotel/ae/mutara.ru.html'],
    ]);
    expect(due[0]).toMatchObject({ name: 'Lambdora Coast', country: 'Борея', attemptedAt: null });
    // Nothing searched for them.
    expect((await links.queueSearches(400)).queued).toBe(0);

    // The invariant: linked = waiting + those whose next reading is later (read or tried lately),
    // for every country read, in one pass of the data.
    const invariant = async () => {
      const { waiting, links: numbers } = await reading.overview(now);
      const later = await db
        .select({ hotelId: priorityHotelReads.hotelId, nextAt: priorityHotelReads.nextAt })
        .from(priorityHotelReads);
      const pages = new Set(
        [...(await reading.due(now)), ...(await reading.due(new Date(now.getTime() + 1e12)))].map(
          (one) => one.hotelId,
        ),
      );
      const scheduled = later.filter((read) => pages.has(read.hotelId) && read.nextAt > now);
      expect(numbers.linked).toBe(waiting + scheduled.length);
      expect(waiting).toBe(await reading.waiting(now));
      expect(numbers).toEqual(await links.counts());
      expect(numbers.linked + numbers.waiting + numbers.searched + numbers.unmatched).toBe(
        numbers.total,
      );
      return { waiting, numbers };
    };
    expect(await invariant()).toMatchObject({ waiting: 2, numbers: { linked: 2 } });
    await db.insert(priorityHotelReads).values({
      hotelId: ids.lambdora!,
      pageUrl: 'https://www.booking.com/hotel/ae/lambdora.ru.html',
      outcome: 'ok',
      attemptedAt: now,
      readAt: now,
      nextAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
    });
    expect(await invariant()).toMatchObject({ waiting: 1, numbers: { linked: 2 } });
    values['hotels.bookingPhotoCountries'] = { countries: 'Атлантида, Борея' };
    expect(await invariant()).toMatchObject({ waiting: 2, numbers: { total: 11, linked: 3 } });
    await db.delete(priorityHotelReads);
  });

  it('keeps the photos of Booking.com of a hotel switched off shown lately through a hotel of the catalogs and its pair only (stage 10, part 78)', async () => {
    const now = new Date();
    await db.insert(priorityHotelPhotos).values({
      hotelId: ids.lambdora!,
      kind: 'hotel',
      storageKey: `hotels/${ids.lambdora}/b1`,
      size: 5,
      source: 'booking',
    });
    await db
      .update(priorityHotels)
      .set({ active: false })
      .where(eq(priorityHotels.id, ids.lambdora!));
    try {
      // Not shown in BOOKING_PHOTOS_KEEP_DAYS: its photos go.
      expect(await reading.stale(now)).toEqual([ids.lambdora]);
      // Shown lately: the row of its pair, without a country, kept them.
      await db
        .update(hotelLinks)
        .set({
          shownAt: new Date(now.getTime() - (BOOKING_PHOTOS_KEEP_DAYS - 1) * 24 * 60 * 60 * 1000),
        })
        .where(and(eq(hotelLinks.supplierId, kompas), eq(hotelLinks.externalId, '17')));
      expect(await reading.stale(now)).toEqual([]);
    } finally {
      await db
        .update(priorityHotels)
        .set({ active: true })
        .where(eq(priorityHotels.id, ids.lambdora!));
      await db.delete(priorityHotelPhotos);
    }
  });

  it('marks each hotel of the list by the state of its reading, as many of each as the numbers of the block (stage 10, part 82)', async () => {
    values['hotels.bookingPhotoCountries'] = { countries: 'Атлантида, Борея' };
    const now = new Date();
    const later = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const page = (key: string) => `https://www.booking.com/hotel/ae/${key}.ru.html`;
    await db.insert(priorityHotelReads).values([
      // Read well, the next reading later: read.
      {
        hotelId: ids.lambdora!,
        pageUrl: page('lambdora'),
        outcome: 'ok',
        attemptedAt: now,
        readAt: now,
        nextAt: later,
      },
      // Tried, not read, the next try later: failed.
      {
        hotelId: ids.mutara!,
        pageUrl: page('mutara'),
        outcome: 'check',
        attemptedAt: now,
        readAt: null,
        nextAt: later,
      },
    ]);
    await db.insert(priorityHotelPhotos).values(
      [false, false, true].map((hidden, at) => ({
        hotelId: ids.lambdora!,
        kind: 'hotel' as const,
        storageKey: `hotels/${ids.lambdora}/s${at}`,
        size: 5,
        source: 'booking' as const,
        hidden,
      })),
    );
    try {
      const { waiting, links: numbers, hotels } = await reading.states(now);
      const states = (state: string) =>
        [...hotels].filter(([, one]) => one.state === state).map(([id]) => id);
      // The marks of the rows and the numbers of the block agree.
      expect(states('waiting')).toHaveLength(waiting);
      expect(waiting).toBe((await reading.overview(now)).waiting);
      expect(states('read').length + states('failed').length + waiting).toBe(numbers.linked);
      expect(states('searching')).toHaveLength(numbers.waiting);
      expect(states('not_found')).toHaveLength(numbers.searched);
      expect(states('unmatched')).toHaveLength(numbers.unmatched);
      expect(hotels.size).toBe(numbers.total);
      // Each where it is.
      expect(hotels.get(ids.lambdora!)).toEqual({
        state: 'read',
        photos: 2,
        rooms: 0,
        readAt: now.toISOString(),
        attemptedAt: now.toISOString(),
      });
      expect(hotels.get(ids.mutara!)).toMatchObject({ state: 'failed', readAt: null });
      expect(hotels.get(ids.betrix!)).toMatchObject({ state: 'waiting', attemptedAt: null });
      expect(hotels.get(ids.gamyra!)?.state).toBe('not_found');
      expect(hotels.get(ids.deltaro!)?.state).toBe('searching');
      expect(hotels.get(ids.epsiloma!)?.state).toBe('unmatched');
      // A chain, a hotel switched off, a country not read: no mark.
      expect(hotels.has(ids.alphoraChain!)).toBe(false);
      expect(hotels.has(ids.iotara!)).toBe(false);
      expect(hotels.has(ids.kappira!)).toBe(false);
      // Due again: waiting, its photos counted still.
      const due = await reading.states(new Date(later.getTime() + 1));
      expect(due.hotels.get(ids.lambdora!)?.state).toBe('waiting');
      expect(due.hotels.get(ids.mutara!)?.state).toBe('waiting');
      expect(due.hotels.get(ids.lambdora!)?.photos).toBe(2);
    } finally {
      await db.delete(priorityHotelReads);
      await db.delete(priorityHotelPhotos);
    }
  });
});
