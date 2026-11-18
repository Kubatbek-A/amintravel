import {
  PRIORITY_HOTEL_ALIASES_MAX as CONTRACT_ALIASES_MAX,
  PRIORITY_HOTEL_COUNTRY_MAX as CONTRACT_COUNTRY_MAX,
  PRIORITY_HOTEL_KINDS as CONTRACT_KINDS,
  PRIORITY_HOTEL_NAME_MAX as CONTRACT_NAME_MAX,
  PRIORITY_HOTEL_NOTE_MAX as CONTRACT_NOTE_MAX,
  PRIORITY_HOTEL_RESORT_MAX as CONTRACT_RESORT_MAX,
  PRIORITY_HOTEL_SEGMENTS as CONTRACT_SEGMENTS,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import {
  PRIORITY_HOTEL_ALIASES_MAX,
  PRIORITY_HOTEL_COUNTRY_MAX,
  PRIORITY_HOTEL_KINDS,
  PRIORITY_HOTEL_NAME_MAX,
  PRIORITY_HOTEL_NOTE_MAX,
  PRIORITY_HOTEL_RESORT_MAX,
  PRIORITY_HOTEL_SEGMENTS,
} from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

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

interface SeededRow {
  country: string;
  resort: string | null;
  name: string;
  kind: string;
  aliases: string[];
  segment: string | null;
  first: boolean;
  last: boolean;
  adults_only_from: number | null;
  note: string | null;
  active: boolean;
}

/**
 * The table of the agency's hotels (migration 0053, stage 10, part 1): the owner's five lists as
 * its first rows, its checks, and a second run that writes nothing. A database of its own.
 */
describe('the table of the agency hotels', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const rowOf = async (country: string, name: string): Promise<SeededRow | undefined> =>
    (
      await client.query<SeededRow>(
        'SELECT country, resort, name, kind, aliases, segment, first, last, adults_only_from, note, active FROM priority_hotels WHERE country = $1 AND name = $2',
        [country, name],
      )
    ).rows[0];

  it('has the kinds, the segments and the limits of the contract', () => {
    expect([...PRIORITY_HOTEL_KINDS]).toEqual([...CONTRACT_KINDS]);
    expect([...PRIORITY_HOTEL_SEGMENTS]).toEqual([...CONTRACT_SEGMENTS]);
    expect([
      PRIORITY_HOTEL_COUNTRY_MAX,
      PRIORITY_HOTEL_RESORT_MAX,
      PRIORITY_HOTEL_NAME_MAX,
      PRIORITY_HOTEL_NOTE_MAX,
      PRIORITY_HOTEL_ALIASES_MAX,
    ]).toEqual([
      CONTRACT_COUNTRY_MAX,
      CONTRACT_RESORT_MAX,
      CONTRACT_NAME_MAX,
      CONTRACT_NOTE_MAX,
      CONTRACT_ALIASES_MAX,
    ]);
  });

  it('starts with the five lists of the owner: rows by country, the chains, the marks', async () => {
    const { rows } = await client.query<{
      country: string;
      rows: number;
      chains: number;
      first: number;
      last: number;
      adults: number;
    }>(
      `SELECT country, count(*)::int AS rows, count(*) FILTER (WHERE kind = 'chain')::int AS chains,
         count(*) FILTER (WHERE first)::int AS first, count(*) FILTER (WHERE last)::int AS last,
         count(*) FILTER (WHERE adults_only_from IS NOT NULL)::int AS adults
       FROM priority_hotels GROUP BY country ORDER BY country`,
    );
    expect(rows).toEqual([
      { country: 'Вьетнам', rows: 69, chains: 1, first: 5, last: 0, adults: 0 },
      { country: 'ОАЭ', rows: 124, chains: 0, first: 38, last: 3, adults: 0 },
      { country: 'Таиланд', rows: 84, chains: 0, first: 7, last: 2, adults: 4 },
      { country: 'Турция', rows: 89, chains: 6, first: 30, last: 3, adults: 1 },
    ]);
    const { rows: everyRow } = await client.query<{ bad: number }>(
      `SELECT count(*)::int AS bad FROM priority_hotels
       WHERE NOT active OR name ~ '[*⭐✔]|\\.$|//|''' OR name <> btrim(name) OR name ~ '  '`,
    );
    expect(everyRow).toEqual([{ bad: 0 }]);
  });

  it('keeps what each line of the lists says', async () => {
    expect(await rowOf('Турция', 'CORENDON PLAYA KEMER')).toEqual({
      country: 'Турция',
      resort: 'Кемер',
      name: 'CORENDON PLAYA KEMER',
      kind: 'hotel',
      aliases: [],
      segment: 'middle',
      first: true,
      last: false,
      adults_only_from: null,
      note: 'молодёжный отель',
      active: true,
    });
    expect(await rowOf('Турция', 'ORANGE COUNTY RESORT KEMER')).toMatchObject({
      adults_only_from: 18,
      segment: 'middle',
    });
    expect(await rowOf('Турция', 'RIXOS SUNGATE')).toMatchObject({
      last: true,
      first: false,
      note: 'устаревший',
      segment: 'premium',
    });
    expect(await rowOf('Турция', 'RIXOS')).toMatchObject({ kind: 'chain', first: true });
    expect(await rowOf('Турция', 'RAI PREMIUM TEKIROVA')).toMatchObject({
      aliases: ['QUEENS PARK RAI TEKIROVA'],
    });
    expect(await rowOf('Турция', 'RUBI PLATINUM SIGN')).toMatchObject({
      resort: 'Аланья, Тюрклер',
    });
    expect(await rowOf('ОАЭ', 'Citymax Hotel Al Barsha New')).toMatchObject({
      last: true,
      note: 'в очень крайнем случае',
      resort: 'Дубай, Al Barsha',
    });
    expect(await rowOf('ОАЭ', 'Movenpick Resort Al Marjan Island')).toMatchObject({
      first: true,
    });
    expect(await rowOf('ОАЭ', 'Atlantis The Palm Dubai')).toMatchObject({
      first: true,
      segment: 'lux',
    });
    expect(await rowOf('ОАЭ', 'NH Collection Dubai The Palm')).toMatchObject({
      first: true,
      segment: null,
      resort: 'Дубай, Palm Jumeirah, ствол',
    });
    expect(await rowOf('ОАЭ', 'Burj Al Arab')).toMatchObject({ segment: 'lux' });
    expect(await rowOf('ОАЭ', 'Marina View Hotel Apartments')).toMatchObject({
      first: true,
      note: 'апартаменты',
    });
    expect(await rowOf('Таиланд', 'Thavorn Beach Village & Spa')).toMatchObject({
      resort: 'Пхукет, Патонг',
      segment: 'premium',
      note: 'старый отель',
      last: false,
    });
    expect(await rowOf('Таиланд', 'SUNPRIME KAMALA BEACH')).toMatchObject({ adults_only_from: 16 });
    expect(await rowOf('Таиланд', 'THE SIS KATA RESORT')).toMatchObject({ adults_only_from: 12 });
    expect(await rowOf('Таиланд', 'Sole Mio Boutique Hotel & Wellness')).toMatchObject({
      adults_only_from: 18,
    });
    expect(await rowOf('Таиланд', 'Days Inn by Wyndham Patong Beach Phuket')).toMatchObject({
      last: true,
      note: 'крайний случай',
    });
    expect(await rowOf('Вьетнам', 'Vinpearl')).toMatchObject({
      kind: 'chain',
      segment: 'premium',
    });
    expect(await rowOf('Вьетнам', 'Anvista Hotel')).toMatchObject({ segment: 'budget' });
    expect(await rowOf('Вьетнам', 'Muong Thanh Luxury Phu Quoc Hotel')).toMatchObject({
      resort: 'Фукуок, Duong To',
      note: 'пляж через дорогу, 250 м',
    });
    expect(await rowOf('Вьетнам', 'Wink Hotel Danang Centre')).toMatchObject({
      note: '3,5 км от пляжа',
    });
  });

  it('refuses a row advised first and last, another kind or segment, a name twice in a country', async () => {
    const insert = (columns: string, values: string) =>
      brokenConstraint(client.query(`INSERT INTO priority_hotels (${columns}) VALUES (${values})`));

    expect(await insert('country, name, first, last', `'Турция', 'X', true, true`)).toBe(
      'priority_hotels_mark_check',
    );
    expect(await insert('country, name, kind', `'Турция', 'X', 'resort'`)).toBe(
      'priority_hotels_kind_check',
    );
    expect(await insert('country, name, segment', `'Турция', 'X', 'cheap'`)).toBe(
      'priority_hotels_segment_check',
    );
    expect(await insert('country, name, adults_only_from', `'Турция', 'X', 0`)).toBe(
      'priority_hotels_age_check',
    );
    expect(await insert('country, name', `'Турция', ''`)).toBe('priority_hotels_texts_check');
    // The line of the beach (stage 10, part 7): 1 to 3, of a hotel only.
    expect(await insert('country, name, beach_line', `'Турция', 'X', 4`)).toBe(
      'priority_hotels_beach_line_check',
    );
    expect(await insert('country, name, kind, beach_line', `'Турция', 'X', 'chain', 1`)).toBe(
      'priority_hotels_beach_line_check',
    );
    expect(
      await insert('country, name, aliases', `'Турция', 'X', ARRAY['a','b','c','d','e','f']`),
    ).toBe('priority_hotels_aliases_check');
    expect(await insert('country, name', `'турция', 'lago hotel'`)).toBe(
      'priority_hotels_country_name_key',
    );
    expect(await insert('country, name', `'ОАЭ', 'LAGO HOTEL'`)).toBeUndefined();
    await client.query(`DELETE FROM priority_hotels WHERE country = 'ОАЭ' AND name = 'LAGO HOTEL'`);
  });

  it('runs again without writing a row: neither one deleted nor one changed comes back', async () => {
    await client.query(`DELETE FROM priority_hotels WHERE name = 'LAGO HOTEL'`);
    await client.query(`UPDATE priority_hotels SET note = 'правка менеджера' WHERE name = 'RIXOS'`);
    await client.query(
      `UPDATE priority_hotels SET beach_line = 1 WHERE name = 'CORENDON PLAYA KEMER'`,
    );
    const before = (await client.query('SELECT count(*)::int AS rows FROM priority_hotels')).rows;

    const reopened = await reopenMigrationsFrom(client, '0053_priority_hotels');
    expect(await runMigrations(url)).toEqual({ applied: reopened });

    expect((await client.query('SELECT count(*)::int AS rows FROM priority_hotels')).rows).toEqual(
      before,
    );
    expect(await rowOf('Турция', 'RIXOS')).toMatchObject({ note: 'правка менеджера' });
    expect(
      (
        await client.query(
          `SELECT beach_line FROM priority_hotels WHERE name = 'CORENDON PLAYA KEMER'`,
        )
      ).rows,
    ).toEqual([{ beach_line: 1 }]);
    expect(await rowOf('Турция', 'LAGO HOTEL')).toBeUndefined();
  });
});
