import {
  AI_RUN_SOURCES as CONTRACT_SOURCES,
  HOTEL_PHOTO_CAPTION_MAX as CONTRACT_CAPTION_MAX,
  HOTEL_PHOTO_KINDS as CONTRACT_KINDS,
  HOTEL_PHOTO_SOURCES as CONTRACT_PHOTO_SOURCES,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { BOOKING_PHOTO_KINDS } from '../src/hotels/booking-photo-kinds.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  AI_RUN_SOURCES,
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_KINDS,
  HOTEL_PHOTO_SOURCES,
} from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/**
 * Migration 0119 (stage 10, part 69; task 12, items 9, 11–16), in a database of its own: a photo
 * of before is the agency's own and stays as it was; the release before still writes its kinds; the
 * types of rooms, the new columns of a photo, the reads of the pages and their checks; deleting a
 * type of room takes its photos; run again, nothing changes.
 */
describe('migration 0119_booking_photos', () => {
  let name: string;
  let url: string;
  let client: pg.Client;
  let hotelId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    url = database.url;
    const before = await migrationsUpTo('0118_whatsapp_number_keys');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO priority_hotels (country, name) VALUES ('ОАЭ', 'Migration Test Hotel') RETURNING id",
    );
    hotelId = rows[0]!.id;
    // A photo of part 61, as the release before writes it.
    await client.query(
      "INSERT INTO priority_hotel_photos (hotel_id, kind, caption, position, storage_key, size) VALUES ($1, 'beach', 'Пляж', 3, 'hotels/x/old', 10)",
      [hotelId],
    );
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  it('has the kinds, the sources and the length of a caption of the contract; the kinds of Booking.com among them', () => {
    expect([...HOTEL_PHOTO_KINDS]).toEqual([...CONTRACT_KINDS]);
    expect([...HOTEL_PHOTO_SOURCES]).toEqual([...CONTRACT_PHOTO_SOURCES]);
    expect([...AI_RUN_SOURCES]).toEqual([...CONTRACT_SOURCES]);
    expect(HOTEL_PHOTO_CAPTION_MAX).toBe(CONTRACT_CAPTION_MAX);
    expect(HOTEL_PHOTO_KINDS.slice(0, BOOKING_PHOTO_KINDS.length)).toEqual([
      ...BOOKING_PHOTO_KINDS,
    ]);
  });

  it('keeps a photo of before as the agency’s own, and the release before still writes what it knew', async () => {
    // 0119, and 0120 of part 70, 0121 of part 71, 0122 of part 72, 0123 of part 90, 0124 of part 92, 0125 of part 93, 0126 of part 95, 0127 of part 97, 0128 of part 98, 0129 and 0130 of part 99, 0131 of part 104, 0132 of part 106, 0133 of part 107, 0134 of part 110 after it.
    expect(await runMigrations(url)).toEqual({ applied: 16 });
    const { rows } = await client.query(
      'SELECT kind, caption, position, source, room_id, hidden, booking_photo_id, edited_at FROM priority_hotel_photos',
    );
    // 0122 (part 72): no manager changed it.
    expect(rows).toEqual([
      {
        kind: 'beach',
        caption: 'Пляж',
        position: 3,
        source: 'own',
        room_id: null,
        hidden: false,
        booking_photo_id: null,
        edited_at: null,
      },
    ]);
    // The release before: its kinds, its places, without the new columns.
    for (const kind of ['hotel', 'room', 'beach', 'territory']) {
      await client.query(
        "INSERT INTO priority_hotel_photos (hotel_id, kind, position, storage_key, size) VALUES ($1, $2, 99, 'hotels/x/' || $2, 10)",
        [hotelId, kind],
      );
    }
    await client.query("DELETE FROM priority_hotel_photos WHERE storage_key <> 'hotels/x/old'");
  });

  it('keeps the types of rooms, the photos of a type, the reads, and refuses what does not fit', async () => {
    const { rows } = await client.query<{ id: string }>(
      'INSERT INTO priority_hotel_rooms (hotel_id, booking_id, name, full_name, adults, children, guests, area, beds, read_at) VALUES ($1, 361360901, \'Делюкс\', \'Делюкс (скидка)\', 2, 2, 3, 33, \'[[{"kind":"SOFA_BED","count":1}]]\', now()) RETURNING id',
      [hotelId],
    );
    const roomId = rows[0]!.id;
    const photo = (values: Record<string, unknown>) => {
      const all = {
        hotel_id: hotelId,
        kind: 'room',
        storage_key: `k${Math.random()}`,
        size: 5,
        ...values,
      };
      const keys = Object.keys(all);
      return client.query(
        `INSERT INTO priority_hotel_photos (${keys.join(', ')}) VALUES (${keys.map((_, at) => `$${at + 1}`).join(', ')})`,
        Object.values(all),
      );
    };
    for (const kind of CONTRACT_KINDS) {
      expect(
        await brokenConstraint(photo({ kind, source: 'booking', booking_photo_id: 5_123_456_789 })),
      ).toBeUndefined();
    }
    expect(
      await brokenConstraint(
        photo({ room_id: roomId, source: 'booking', position: 999, hidden: true }),
      ),
    ).toBeUndefined();
    expect(await brokenConstraint(photo({ kind: 'lobby' }))).toBe(
      'priority_hotel_photos_kind_check',
    );
    expect(await brokenConstraint(photo({ source: 'tripadvisor' }))).toBe(
      'priority_hotel_photos_source_check',
    );
    expect(await brokenConstraint(photo({ kind: 'pool', room_id: roomId }))).toBe(
      'priority_hotel_photos_room_check',
    );
    expect(await brokenConstraint(photo({ position: 1000 }))).toBe(
      'priority_hotel_photos_position_check',
    );
    expect(await brokenConstraint(photo({ source_caption: 'я'.repeat(301) }))).toBe(
      'priority_hotel_photos_source_texts_check',
    );
    expect(
      await brokenConstraint(
        client.query(
          "INSERT INTO priority_hotel_rooms (hotel_id, booking_id, name, full_name, read_at) VALUES ($1, 361360901, 'Другой', 'Другой', now())",
          [hotelId],
        ),
      ),
    ).toBe('priority_hotel_rooms_hotel_id_booking_id_key');
    expect(
      await brokenConstraint(
        client.query(
          "INSERT INTO priority_hotel_rooms (hotel_id, booking_id, name, full_name, adults, read_at) VALUES ($1, 2, 'Минус', 'Минус', -1, now())",
          [hotelId],
        ),
      ),
    ).toBe('priority_hotel_rooms_counts_check');

    // A type of room deleted takes its photos with it.
    await client.query('DELETE FROM priority_hotel_rooms WHERE id = $1', [roomId]);
    const left = await client.query(
      'SELECT count(*)::int AS n FROM priority_hotel_photos WHERE room_id IS NOT NULL',
    );
    expect(left.rows[0]).toEqual({ n: 0 });

    await client.query(
      "INSERT INTO priority_hotel_reads (hotel_id, page_url, outcome, attempted_at, next_at) VALUES ($1, 'https://www.booking.com/hotel/ae/test.ru.html', 'check', now(), now())",
      [hotelId],
    );
    expect(
      await brokenConstraint(
        client.query("UPDATE priority_hotel_reads SET outcome = 'blocked' WHERE hotel_id = $1", [
          hotelId,
        ]),
      ),
    ).toBe('priority_hotel_reads_outcome_check');
    expect(
      await brokenConstraint(
        client.query(
          "UPDATE priority_hotel_reads SET page_url = 'https://evil.example/x' WHERE hotel_id = $1",
          [hotelId],
        ),
      ),
    ).toBe('priority_hotel_reads_page_url_check');
    // A run of a model at a photo of a hotel: no conversation.
    await client.query(
      "INSERT INTO ai_runs (model, effort, source) VALUES ('gpt-6-luna', 'none', 'hotel_photo')",
    );
  });

  it('changes nothing when run again; deleting the hotel takes its rooms, photos and read', async () => {
    const count = async (table: string) =>
      (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
    const photos = await count('priority_hotel_photos');
    const reopened = await reopenMigrationsFrom(client, '0119_booking_photos');
    // 0119, 0120 (part 70), 0121 (part 71), 0122 (part 72), 0123 (part 90), 0124 (part 92), 0125 (part 93), 0126 (part 95), 0127 (part 97), 0128 (part 98), 0129 and 0130 (part 99), 0131 (part 104), 0132 (part 106), 0133 (part 107), 0134 (part 110).
    expect(reopened).toBe(16);
    expect(await runMigrations(url)).toEqual({ applied: 16 });
    expect(await count('priority_hotel_photos')).toBe(photos);
    expect(await count('priority_hotel_reads')).toBe(1);

    await client.query('DELETE FROM priority_hotels WHERE id = $1', [hotelId]);
    expect(await count('priority_hotel_photos')).toBe(0);
    expect(await count('priority_hotel_rooms')).toBe(0);
    expect(await count('priority_hotel_reads')).toBe(0);
  });
});
