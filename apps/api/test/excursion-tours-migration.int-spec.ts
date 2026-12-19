import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  datesShown,
  excursionCountries,
  excursionDetailsForAi,
  excursionForAi,
  excursionLines,
  excursionList,
  sameCountry,
} from '../src/ai/excursion-tours-for-ai.js';
import { createDb, createPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { loadConfig } from '../src/config/config.js';
import { ExcursionTours } from '../src/excursions/excursion-tours.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0128 (stage 10, part 98 — the owner: «Внеси все туры и их детали из фото и документов
 * и скринов»), in databases of its own: a clean one gets the partner's four tours and their 30
 * dates; run again, nothing changes; a tour a manager made before («великолепный век», another case)
 * stays with its own date, the other three come. The tours as the AI reads them (part 97): the
 * list of Turkey, no partner anywhere, the fee on arrival of three, «Османская империя» left out
 * while it has no date.
 */

/** A day before every date of the schedules: the test reads the same whatever today is. */
const BEFORE_ALL = '2026-12-01';
const FORBIDDEN = /наследи\p{L}*\s+турци|best\s*service/iu;

type TourRow = { name: string; dates: number };
async function tours(client: pg.Client): Promise<TourRow[]> {
  const { rows } = await client.query<TourRow>(
    `SELECT t.name, count(d.departs_on)::int AS dates FROM excursion_tours t
       LEFT JOIN excursion_tour_dates d ON d.tour_id = t.id GROUP BY t.id, t.name ORDER BY t.name COLLATE "C"`,
  );
  return rows;
}

describe('migration 0128_excursion_tours_partner', () => {
  const databases: string[] = [];
  let clean: { url: string; client: pg.Client };
  let kept: { url: string; client: pg.Client };

  async function database(upTo?: string) {
    const made = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databases.push(made.name);
    if (upTo !== undefined) {
      const before = await migrationsUpTo(upTo);
      try {
        await runMigrations(made.url, { migrationsFolder: before.folder });
      } finally {
        await before.remove();
      }
    }
    const client = new pg.Client({ connectionString: made.url });
    await client.connect();
    return { url: made.url, client };
  }

  beforeAll(async () => {
    clean = await database();
    kept = await database('0127_excursion_tours');
  });

  afterAll(async () => {
    await clean.client.end();
    await kept.client.end();
    for (const name of databases) await dropDatabase(inject('adminUrl'), name);
  });

  it('writes the four tours of Turkey and their 30 dates into a clean database', async () => {
    await runMigrations(clean.url);

    expect(await tours(clean.client)).toEqual([
      { name: 'Бест-комби', dates: 10 },
      { name: 'Великолепный век', dates: 7 },
      { name: 'Османская империя', dates: 0 },
      { name: 'Стамбул - Каппадокия', dates: 13 },
    ]);
    const { rows } = await clean.client.query(
      `SELECT DISTINCT country, departure_city, nights, partner, active, d.currency
         FROM excursion_tours t JOIN excursion_tour_dates d ON d.tour_id = t.id`,
    );
    expect(rows).toEqual([
      {
        country: 'Турция',
        departure_city: 'Бишкек',
        nights: 7,
        partner: 'Наследие Турции',
        active: true,
        currency: 'USD',
      },
    ]);
    const fees = await clean.client.query(
      'SELECT name, arrival_fee IS NOT NULL AS fee, single_fee FROM excursion_tours ORDER BY name',
    );
    expect(fees.rows).toEqual([
      { name: 'Бест-комби', fee: false, single_fee: '250 USD' },
      { name: 'Великолепный век', fee: true, single_fee: '200 USD' },
      { name: 'Османская империя', fee: true, single_fee: '200 USD' },
      { name: 'Стамбул - Каппадокия', fee: true, single_fee: '200 USD' },
    ]);
  });

  it('changes nothing when run again', async () => {
    const before = await clean.client.query(
      'SELECT id, name, updated_at FROM excursion_tours ORDER BY name',
    );
    const reopened = await reopenMigrationsFrom(clean.client, '0128_excursion_tours_partner');
    // 0128 and the migrations after it (stage 10, part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134).
    expect(reopened).toBe(7);
    expect(await runMigrations(clean.url)).toEqual({ applied: 7 });

    const after = await clean.client.query(
      'SELECT id, name, updated_at FROM excursion_tours ORDER BY name',
    );
    expect(after.rows).toEqual(before.rows);
    expect(
      (await clean.client.query('SELECT count(*)::int AS n FROM excursion_tour_dates')).rows,
    ).toEqual([{ n: 30 }]);
  });

  it('keeps a tour a manager made before, in another case, with its own date; writes the other three', async () => {
    const { rows } = await kept.client.query<{ id: string }>(
      `INSERT INTO excursion_tours (name, country, route, departure_city, nights, program)
       VALUES ('великолепный век', 'турция', 'Стамбул - Анталия', 'Бишкек', 7, 'Своя программа')
       RETURNING id`,
    );
    const own = rows[0]!.id;
    await kept.client.query(
      "INSERT INTO excursion_tour_dates (tour_id, departs_on, price) VALUES ($1, '2027-01-10', 555)",
      [own],
    );

    // 0128, 0129 and 0130 of part 99, 0131 of part 104, 0132 of part 106, 0133 of part 107, 0134 of part 110.
    expect(await runMigrations(kept.url)).toEqual({ applied: 7 });

    expect(await tours(kept.client)).toEqual([
      { name: 'Бест-комби', dates: 10 },
      { name: 'Османская империя', dates: 0 },
      { name: 'Стамбул - Каппадокия', dates: 13 },
      { name: 'великолепный век', dates: 1 },
    ]);
    const mine = await kept.client.query(
      `SELECT t.country, t.route, t.program, t.partner, d.departs_on::text AS day, d.price::int AS price
         FROM excursion_tours t JOIN excursion_tour_dates d ON d.tour_id = t.id WHERE t.id = $1`,
      [own],
    );
    expect(mine.rows).toEqual([
      {
        country: 'турция',
        route: 'Стамбул - Анталия',
        program: 'Своя программа',
        partner: null,
        day: '2027-01-10',
        price: 555,
      },
    ]);
  });

  it('gives the AI the list of Turkey: three tours with dates, no partner, the fee of three, no «Османская империя»', async () => {
    const pool = createPool(loadConfig({ DATABASE_URL: clean.url }), 'amin-test', () => undefined);
    try {
      const all = await new ExcursionTours(createDb(pool)).active(BEFORE_ALL);
      expect(all.map((tour) => [tour.name, tour.dates.length])).toEqual([
        ['Бест-комби', 10],
        ['Великолепный век', 7],
        ['Стамбул - Каппадокия', 13],
      ]);

      // The line of the turn and the question of the kind of the rest: Turkey and its three tours.
      const countries = excursionCountries(all);
      expect(countries).toEqual([
        { country: 'Турция', tours: ['Бест-комби', 'Великолепный век', 'Стамбул - Каппадокия'] },
      ]);
      const lines = excursionLines(countries, true).join('\n');
      expect(lines).toContain('Турция - «Бест-комби», «Великолепный век», «Стамбул - Каппадокия»');
      expect(lines).not.toContain('Османская');

      // search_excursion_tours: the list the customer gets and what the model reads.
      const turkey = all.filter((tour) => sameCountry(tour.country, 'турция'));
      const shown = turkey.map((tour) => ({ tour, ...datesShown(tour.dates, null) }));
      for (const channel of ['whatsapp', 'instagram'] as const) {
        const { list, listed } = excursionList('Турция', shown, channel);
        expect(listed).toBe(3);
        expect(list.text).not.toMatch(FORBIDDEN);
        expect(
          list.text.match(/❗ Обязательная доплата по прилёте: 300 USD с человека/gu),
        ).toHaveLength(2);
        expect(list.text).toContain('🛏️ Доплата за одноместное размещение: 250 USD');
      }
      const { list } = excursionList('Турция', shown, 'whatsapp');
      expect(list.text).toContain('📅 26.12.2026 - от 499 USD');
      expect(list.text).toContain('📅 27.12.2026 - от 1 099 USD');
      expect(list.text).toContain('✈️ Вылет из Бишкека, 7 ночей');

      const forAi = shown.map((one) => excursionForAi(one, null));
      expect(JSON.stringify(forAi)).not.toMatch(FORBIDDEN);
      expect(forAi.map((one) => [one.tour, one.arrival_fee !== null])).toEqual([
        ['Бест-комби', false],
        ['Великолепный век', true],
        ['Стамбул - Каппадокия', true],
      ]);

      // get_excursion_tour: the whole program, no partner, no note of the managers.
      for (const tour of all) {
        const details = excursionDetailsForAi(tour);
        expect(JSON.stringify(details)).not.toMatch(FORBIDDEN);
        expect(details.program).toBe(tour.program);
        expect(details).not.toHaveProperty('note');
      }
    } finally {
      await pool.end();
    }
  });
});
