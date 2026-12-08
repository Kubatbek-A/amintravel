import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  priorityHotelPhotos,
  priorityHotelRooms,
  priorityHotels,
  searches,
  supplierCountries,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import {
  AGENCY_HOTELS_PER_REQUEST,
  PriorityHotels,
} from '../src/priority-hotels/priority-hotels.js';

/**
 * The marks of the agency's list for the hotels of a search (stage 10, part 1), over the first rows
 * of migration 0053 in the database of the run: by the names of a hotel, within its country as the
 * catalogs name it.
 */
describe('the agency hotels of a search', () => {
  let pool: pg.Pool;
  let db: Db;
  let service: PriorityHotels;
  let kompas: string;
  const searchIds: string[] = [];

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    service = new PriorityHotels(db);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    await db.insert(supplierCountries).values([
      { supplierId: kompas, externalId: '9901', name: 'Таиланд', latinName: 'Thailand' },
      {
        supplierId: kompas,
        externalId: '9902',
        name: 'Объединённые Арабские Эмираты',
        latinName: 'UAE',
      },
    ]);
  });

  afterAll(async () => {
    await db
      .delete(supplierCountries)
      .where(
        and(
          eq(supplierCountries.supplierId, kompas),
          inArray(supplierCountries.externalId, ['9901', '9902']),
        ),
      );
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await pool.end();
  });

  it('marks the hotels of a search by their names: a hotel, a chain, one advised last, none', async () => {
    const marks = await service.marksFor('Турция', [
      { key: 'k1', name: 'Corendon Playa Kemer' },
      { key: 'k2', name: 'Rixos Downtown Antalya' },
      { key: 'k3', name: 'Sunny Hill Alanya' },
      { key: 'k4', name: 'Rixos Sungate 5*' },
      { key: 'k5', name: 'Orange County Resort Kemer' },
    ]);

    expect(Object.fromEntries(marks)).toEqual({
      k1: {
        mark: 'first',
        adultsOnlyFrom: null,
        beachLine: null,
        note: 'турфирма советует в первую очередь; средний и выше среднего; молодёжный отель',
      },
      k2: {
        mark: 'first',
        adultsOnlyFrom: null,
        beachLine: null,
        note: 'турфирма советует в первую очередь; премиум',
      },
      k4: {
        mark: 'last',
        adultsOnlyFrom: null,
        beachLine: null,
        note: 'турфирма советует в последнюю очередь; премиум; устаревший',
      },
      k5: {
        mark: 'listed',
        adultsOnlyFrom: 18,
        beachLine: null,
        note: 'турфирма советует; средний и выше среднего; только для взрослых, с 18 лет',
      },
    });
  });

  it('takes any name of a hotel, and the country as the customer or a catalog writes it', async () => {
    const hotel = [
      { key: 'k', name: 'Crystal Copy' },
      { key: 'k', name: 'SUNPRIME KAMALA BEACH' },
    ];

    expect((await service.marksFor('Тайланд', hotel)).get('k')?.adultsOnlyFrom).toBe(16);
    expect((await service.marksFor('Thailand', hotel)).get('k')?.adultsOnlyFrom).toBe(16);
    expect((await service.marksFor('Турция', hotel)).size).toBe(0);
    // «UAE» is the Latin name of a row whose other name is not «ОАЭ»: not the agency's «ОАЭ».
    expect((await service.marksFor('UAE', [{ key: 'k', name: 'Burj Al Arab' }])).size).toBe(0);
    expect((await service.marksFor('ОАЭ', [{ key: 'k', name: 'Burj Al Arab' }])).size).toBe(1);
    expect(await service.marksFor('Турция', [])).toEqual(new Map());
  });

  it('gives the line of the beach of a hotel of the list (stage 10, part 7)', async () => {
    await db
      .update(priorityHotels)
      .set({ beachLine: 1 })
      .where(eq(priorityHotels.name, 'CORENDON PLAYA KEMER'));
    try {
      const marks = await service.marksFor('Турция', [
        { key: 'k1', name: 'Corendon Playa Kemer' },
        { key: 'k2', name: 'Lago Hotel' },
      ]);
      expect(marks.get('k1')?.beachLine).toBe(1);
      expect(marks.get('k2')?.beachLine).toBeNull();
    } finally {
      await db
        .update(priorityHotels)
        .set({ beachLine: null })
        .where(eq(priorityHotels.name, 'CORENDON PLAYA KEMER'));
    }
  });

  it('takes the surest match of the names of one hotel: its own row before its chain', async () => {
    const marks = await service.marksFor('Турция', [
      { key: 'k', name: 'Rixos Premium Belek' },
      { key: 'k', name: 'Rixos Sungate' },
    ]);

    expect(marks.get('k')?.mark).toBe('last');
  });

  it('reads no row switched off', async () => {
    await db
      .update(priorityHotels)
      .set({ active: false })
      .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    try {
      expect((await service.marksFor('Турция', [{ key: 'k', name: 'Lago Hotel' }])).size).toBe(0);
    } finally {
      await db
        .update(priorityHotels)
        .set({ active: true })
        .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    }
    expect((await service.marksFor('Турция', [{ key: 'k', name: 'Lago Hotel' }])).size).toBe(1);
  });

  it('gives the note of the hotel of an offer by the country of its search', async () => {
    const [search] = await db
      .insert(searches)
      .values({
        query: {
          departure: 'Бишкек',
          country: 'Турция',
          resorts: [],
          checkIn: { from: '2026-12-01', to: '2026-12-01' },
          nights: { from: 7, to: 7 },
          adults: 2,
          childrenAges: [],
          meals: [],
          stars: [],
        },
        queryHash: 'priority-hotels-note',
        partial: false,
        resultCount: 0,
        supplierResults: [],
        durationMs: 1,
      })
      .returning();
    searchIds.push(search!.id);

    expect(await service.noteFor({ searchId: search!.id, hotelName: 'Lago Hotel' })).toBe(
      'турфирма советует в первую очередь; премиум',
    );
    expect(await service.noteFor({ searchId: search!.id, hotelName: 'Other Hotel' })).toBeNull();
    expect(
      await service.noteFor({
        searchId: '01923d4e-0000-7000-8000-000000000000',
        hotelName: 'Lago Hotel',
      }),
    ).toBeNull();

    // A supplier names the hotel in Russian: the Latin name of its catalog's row is matched too.
    await db.insert(supplierHotels).values({
      supplierId: kompas,
      externalId: '9911',
      countryExternalId: '9910',
      resortExternalId: '9910',
      name: 'Риксос Сангейт',
      latinName: 'Rixos Sungate',
    });
    try {
      const russian = { searchId: search!.id, hotelName: 'Риксос Сангейт' };
      expect(await service.noteFor(russian)).toBeNull();
      expect(
        await service.noteFor({ ...russian, supplierId: kompas, hotelExternalId: '9911' }),
      ).toBe('турфирма советует в последнюю очередь; премиум; устаревший');
    } finally {
      await db.delete(supplierHotels).where(eq(supplierHotels.externalId, '9911'));
    }
  });

  it('gives the photos kept of the hotel of an offer in their order: the panel’s addresses, or our domain’s for the channels (stage 10, parts 61 and 71)', async () => {
    const search = searchIds[0]!;
    const [lago] = await db
      .select({ id: priorityHotels.id })
      .from(priorityHotels)
      .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    const photos = await db
      .insert(priorityHotelPhotos)
      .values(
        [2, 0, 1].map((position) => ({
          hotelId: lago!.id,
          kind: 'hotel' as const,
          caption: position === 0 ? 'Фасад' : null,
          position,
          storageKey: `hotels/${lago!.id}/test-${position}`,
          size: 10,
        })),
      )
      .returning();
    const byPosition = [...photos].sort((one, other) => one.position - other.position);
    try {
      const offer = { searchId: search, hotelName: 'Lago Hotel 5*' };
      // Stage 10, part 71: all the general ones, the types of rooms beside them.
      expect(await service.keptPhotos(offer, { channel: false })).toEqual({
        general: byPosition.map((photo) => ({
          url: `/api/hotel-photos/${photo.id}`,
          caption: photo.caption,
          kind: 'hotel',
        })),
        rooms: [],
      });
      // The channels fetch them at our domain; without one, none goes.
      expect(await service.keptPhotos(offer, { channel: true })).toBeNull();
      const withDomain = new PriorityHotels(db, { DOMAIN: 'admin.example.com' });
      expect(
        (await withDomain.keptPhotos(offer, { channel: true }))!.general.map((photo) => photo.url),
      ).toEqual(
        byPosition.map((photo) => `https://admin.example.com/api/hotel-photos/${photo.id}`),
      );
      // A row switched off keeps its photos; another hotel has none.
      await db.update(priorityHotels).set({ active: false }).where(eq(priorityHotels.id, lago!.id));
      expect((await service.keptPhotos(offer, { channel: false }))!.general).toHaveLength(3);
      expect(
        await service.keptPhotos(
          { searchId: search, hotelName: 'Other Hotel' },
          { channel: false },
        ),
      ).toBeNull();
    } finally {
      await db.update(priorityHotels).set({ active: true }).where(eq(priorityHotels.id, lago!.id));
      await db.delete(priorityHotelPhotos).where(eq(priorityHotelPhotos.hotelId, lago!.id));
    }
  });

  it('gives the bot the general photos not hidden in the order of their kinds, and the types of rooms with their photos not hidden (stage 10, parts 69 and 71)', async () => {
    const search = searchIds[0]!;
    const [lago] = await db
      .select({ id: priorityHotels.id })
      .from(priorityHotels)
      .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    const rooms = await db
      .insert(priorityHotelRooms)
      .values([
        {
          hotelId: lago!.id,
          bookingId: 2,
          name: 'Семейный номер',
          fullName: 'Семейный номер',
          typeName: 'Семейный',
          adults: 4,
          children: 2,
          guests: 4,
          beds: [[{ kind: 'SOFA_BED', count: 1 }]],
          extraBeds: 0,
          position: 1,
          readAt: new Date(),
        },
        {
          hotelId: lago!.id,
          bookingId: 1,
          name: 'Делюкс',
          fullName: 'Делюкс (скидка)',
          position: 0,
          readAt: new Date(),
        },
      ])
      .returning();
    const [family, deluxe] = rooms;
    const made = await db
      .insert(priorityHotelPhotos)
      .values(
        (
          [
            ['pool', null, false, 0],
            ['room', deluxe!.id, false, 1],
            ['room', deluxe!.id, false, 0],
            ['room', family!.id, true, 0],
            ['beach', null, true, 0],
            ['beach', null, false, 5],
            ['hotel', null, false, 7],
            ['spa', null, false, 1],
          ] as const
        ).map(([kind, roomId, hidden, position], at) => ({
          hotelId: lago!.id,
          kind,
          roomId,
          hidden,
          position,
          source: 'booking' as const,
          caption: kind,
          storageKey: `hotels/${lago!.id}/order-${at}`,
          size: 10,
        })),
      )
      .returning();
    try {
      const offer = { searchId: search, hotelName: 'Lago Hotel 5*' };
      const kept = (await service.keptPhotos(offer, { channel: false }))!;
      expect(kept.general.map((photo) => photo.kind)).toEqual(['hotel', 'beach', 'pool', 'spa']);
      const beach = made.find((photo) => photo.kind === 'beach' && !photo.hidden);
      expect(kept.general[1]!.url).toBe(`/api/hotel-photos/${beach!.id}`);
      const url = (at: number) => ({ url: `/api/hotel-photos/${made[at]!.id}`, caption: 'room' });
      expect(kept.rooms).toEqual([
        {
          name: 'Делюкс',
          typeName: null,
          description: null,
          adults: null,
          children: null,
          guests: null,
          beds: [],
          extraBeds: null,
          photos: [url(2), url(1)],
        },
        {
          name: 'Семейный номер',
          typeName: 'Семейный',
          description: null,
          adults: 4,
          children: 2,
          guests: 4,
          beds: [[{ kind: 'SOFA_BED', count: 1 }]],
          extraBeds: 0,
          // Its only photo is hidden.
          photos: [],
        },
      ]);
      // No hidden photo anywhere.
      const all = [...kept.general, ...kept.rooms.flatMap((room) => room.photos)];
      for (const hidden of made.filter((photo) => photo.hidden)) {
        expect(all.map((photo) => photo.url)).not.toContain(`/api/hotel-photos/${hidden.id}`);
      }
    } finally {
      await db.delete(priorityHotelPhotos).where(eq(priorityHotelPhotos.hotelId, lago!.id));
      await db.delete(priorityHotelRooms).where(eq(priorityHotelRooms.hotelId, lago!.id));
    }
  });

  describe('the hotels of the list a search asks apart (stage 10, part 2)', () => {
    /** The hotels of the owner's search of 2026-11-18 at Belek and Lara, and others, by resort. */
    const HOTELS = [
      ['9931', '9921', 'SPICE HOTEL & SPA'],
      ['9932', '9921', 'BELLIS DELUXE HOTEL'],
      ['9933', '9921', 'RIXOS PARK BELEK'],
      ['9934', '9921', 'PAPILLON ZEUGMA RELAXURY'],
      ['9935', '9922', 'TITANIC DELUXE LARA'],
      ['9936', '9921', 'INNVISTA HOTELS BELEK'],
      ['9937', '9923', 'RIXOS SUNGATE'],
      ['9938', '9923', 'ORANGE COUNTY RESORT KEMER'],
      ['9939', '9924', 'GRAND ISTANBUL HOTEL'],
    ] as const;
    const plan = { supplierId: '', countryId: '9920', resortIds: [] as string[] };

    beforeAll(async () => {
      plan.supplierId = kompas;
      await db.insert(supplierHotels).values(
        HOTELS.map(([externalId, resortExternalId, name]) => ({
          supplierId: kompas,
          externalId,
          countryExternalId: '9920',
          resortExternalId,
          name,
        })),
      );
    });

    afterAll(async () => {
      await db
        .delete(supplierHotels)
        .where(
          and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.countryExternalId, '9920')),
        );
    });

    it('gives those advised first by name, then the others; none advised last, none for adults only with a younger child', async () => {
      const ids = await service.hotelIdsFor('Турция', [plan], [6]);

      // BELLIS, PAPILLON (the chain), RIXOS PARK (the chain RIXOS), SPICE, TITANIC; INNVISTA.
      expect(Object.fromEntries(ids)).toEqual({
        [kompas]: ['9932', '9934', '9933', '9931', '9935', '9936'],
      });
      // Without children the hotel for adults only from 18 is asked too.
      expect((await service.hotelIdsFor('Турция', [plan])).get(kompas)).toEqual([
        '9932',
        '9934',
        '9933',
        '9931',
        '9935',
        '9936',
        '9938',
      ]);
    });

    it('asks those closer to the beach first among those of one mark (stage 10, part 7)', async () => {
      await db
        .update(priorityHotels)
        .set({ beachLine: 1 })
        .where(eq(priorityHotels.name, 'TITANIC DELUXE LARA'));
      try {
        expect((await service.hotelIdsFor('Турция', [plan], [6])).get(kompas)).toEqual([
          '9935',
          '9932',
          '9934',
          '9933',
          '9931',
          '9936',
        ]);
      } finally {
        await db
          .update(priorityHotels)
          .set({ beachLine: null })
          .where(eq(priorityHotels.name, 'TITANIC DELUXE LARA'));
      }
    });

    it('asks only the hotels of the resorts asked, and nothing of a country or a list without them', async () => {
      const lara = await service.hotelIdsFor('Турция', [{ ...plan, resortIds: ['9922', '9924'] }]);

      expect(Object.fromEntries(lara)).toEqual({ [kompas]: ['9935'] });
      expect((await service.hotelIdsFor('Турция', [{ ...plan, countryId: '9929' }])).size).toBe(0);
      expect((await service.hotelIdsFor('Египет', [plan])).size).toBe(0);
      expect((await service.hotelIdsFor('Турция', [])).size).toBe(0);
    });

    it('asks AGENCY_HOTELS_PER_REQUEST hotels at most, those advised first', async () => {
      await db.insert(supplierHotels).values(
        Array.from({ length: AGENCY_HOTELS_PER_REQUEST + 1 }, (_, at) => ({
          supplierId: kompas,
          externalId: String(99_500 + at),
          countryExternalId: '9920',
          resortExternalId: '9921',
          name: `RIXOS TEST ${String(at).padStart(3, '0')}`,
        })),
      );

      const ids = (await service.hotelIdsFor('Турция', [plan])).get(kompas) ?? [];

      expect(ids).toHaveLength(AGENCY_HOTELS_PER_REQUEST);
      expect(ids.slice(0, 3)).toEqual(['9932', '9934', '9933']);
      expect(ids).not.toContain('9936');
    });
  });
});
