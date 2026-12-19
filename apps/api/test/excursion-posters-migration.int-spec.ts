import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { excursionPosterList, NOTHING_SENT } from '../src/ai/excursion-posters.js';
import { datesShown } from '../src/ai/excursion-tours-for-ai.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  EXCURSION_FACTS,
  EXCURSION_POSTER_SAMPLES,
  VEK_NEW_YEAR,
} from '../src/excursions/excursion-poster-texts.js';
import { ExcursionTours } from '../src/excursions/excursion-tours.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0130 (stage 10, part 99), in databases of its own: a clean one gets the posters of the
 * three tours of 0128 and «Важно знать» of the four, the fees as they were; run again, nothing
 * changes; what a manager wrote — a poster of a tour, «Важно знать» of another, a tour renamed —
 * stays; the bot sends the poster of the New Year as the owner wrote it, its date under it.
 */

type PosterRow = {
  name: string;
  title: string;
  from: string;
  to: string;
  text: string;
  facts: string;
};
async function posters(client: pg.Client): Promise<PosterRow[]> {
  const { rows } = await client.query<PosterRow>(
    `SELECT t.name, p.title, p.starts_on::text AS from, p.ends_on::text AS to, p.text, p.facts
       FROM excursion_posters p JOIN excursion_tours t ON t.id = p.tour_id
      ORDER BY t.name, p.starts_on`,
  );
  return rows;
}

describe('migration 0130_excursion_posters_partner', () => {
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
    kept = await database('0129_excursion_posters');
  });

  afterAll(async () => {
    await clean.client.end();
    await kept.client.end();
    for (const name of databases) await dropDatabase(inject('adminUrl'), name);
  });

  it('writes the posters of three tours and «Важно знать» of four into a clean database; the fees as they were', async () => {
    await runMigrations(clean.url);

    const rows = await posters(clean.client);
    expect(rows.map((row) => [row.name, row.title, row.from, row.to])).toEqual([
      ['Бест-комби', 'Новогодняя дата', '2026-12-20', '2026-12-31'],
      ['Бест-комби', 'Январь-март', '2027-01-01', '2027-03-31'],
      ['Великолепный век', 'Новогодняя дата', '2026-12-20', '2026-12-31'],
      ['Великолепный век', 'Январь-март', '2027-01-01', '2027-03-31'],
      ['Стамбул - Каппадокия', 'Новогодняя дата', '2026-12-20', '2026-12-31'],
      ['Стамбул - Каппадокия', 'Январь-март', '2027-01-01', '2027-03-31'],
    ]);
    for (const row of rows) {
      const sample = EXCURSION_POSTER_SAMPLES.find(
        (one) => one.tour === row.name && one.title === row.title,
      )!;
      expect(row.text).toBe(sample.text);
      expect(row.facts).toBe(sample.facts);
    }
    const tours = await clean.client.query<{ name: string; facts: string; single_fee: string }>(
      'SELECT name, facts, single_fee FROM excursion_tours ORDER BY name',
    );
    expect(tours.rows.map((row) => [row.name, row.single_fee])).toEqual([
      ['Бест-комби', '250 USD'],
      ['Великолепный век', '200 USD'],
      ['Османская империя', '200 USD'],
      ['Стамбул - Каппадокия', '200 USD'],
    ]);
    for (const row of tours.rows) expect(row.facts).toBe(EXCURSION_FACTS[row.name]);
    expect(
      (await clean.client.query('SELECT count(*)::int AS n FROM excursion_files')).rows,
    ).toEqual([{ n: 0 }]);
  });

  it('changes nothing when run again', async () => {
    const before = await clean.client.query(
      'SELECT id, updated_at FROM excursion_posters ORDER BY id',
    );
    const tours = await clean.client.query(
      'SELECT id, updated_at FROM excursion_tours ORDER BY id',
    );
    expect(await reopenMigrationsFrom(clean.client, '0130_excursion_posters_partner')).toBe(5);
    // 0130, 0131 of part 104, 0132 of part 106, 0133 of part 107 and 0134 of part 110.
    expect(await runMigrations(clean.url)).toEqual({ applied: 5 });

    expect(
      (await clean.client.query('SELECT id, updated_at FROM excursion_posters ORDER BY id')).rows,
    ).toEqual(before.rows);
    expect(
      (await clean.client.query('SELECT id, updated_at FROM excursion_tours ORDER BY id')).rows,
    ).toEqual(tours.rows);
  });

  it('keeps what a manager wrote: a poster of a tour, «Важно знать» of another; a tour renamed is not touched', async () => {
    const id = async (name: string) =>
      (
        await kept.client.query<{ id: string }>('SELECT id FROM excursion_tours WHERE name = $1', [
          name,
        ])
      ).rows[0]!.id;
    const vek = await id('Великолепный век');
    await kept.client.query(
      `INSERT INTO excursion_posters (tour_id, title, text, starts_on, ends_on)
       VALUES ($1, 'Моя афиша', 'Свой текст', '2027-01-01', '2027-01-31')`,
      [vek],
    );
    await kept.client.query("UPDATE excursion_tours SET facts = 'Свои сведения' WHERE id = $1", [
      await id('Стамбул - Каппадокия'),
    ]);
    await kept.client.query("UPDATE excursion_tours SET name = 'Бест комби плюс' WHERE id = $1", [
      await id('Бест-комби'),
    ]);

    expect(await runMigrations(kept.url)).toEqual({ applied: 5 });

    expect((await posters(kept.client)).map((row) => [row.name, row.title])).toEqual([
      ['Великолепный век', 'Моя афиша'],
      ['Стамбул - Каппадокия', 'Новогодняя дата'],
      ['Стамбул - Каппадокия', 'Январь-март'],
    ]);
    const facts = await kept.client.query<{ name: string; facts: string | null }>(
      'SELECT name, facts FROM excursion_tours ORDER BY name',
    );
    expect(facts.rows).toEqual([
      { name: 'Бест комби плюс', facts: null },
      { name: 'Великолепный век', facts: EXCURSION_FACTS['Великолепный век'] },
      { name: 'Османская империя', facts: EXCURSION_FACTS['Османская империя'] },
      { name: 'Стамбул - Каппадокия', facts: 'Свои сведения' },
    ]);
  });

  it('gives the bot the poster of the New Year as the owner wrote it, its date and price under it', async () => {
    const pool = createPool(loadConfig({ DATABASE_URL: clean.url }), 'amin-test', () => undefined);
    try {
      const all = await new ExcursionTours(createDb(pool), { DOMAIN: 'amin.example' }).active(
        '2026-12-01',
      );
      const vek = all.find((tour) => tour.name === 'Великолепный век')!;
      expect(vek.facts).toBe(EXCURSION_FACTS['Великолепный век']);
      const made = excursionPosterList(
        'Турция',
        [{ tour: vek, ...datesShown(vek.dates, { from: '2026-12-20', to: '2026-12-31' }) }],
        'whatsapp',
        NOTHING_SENT,
        { again: false },
      );
      expect(made.list!.parts).toEqual([
        `${VEK_NEW_YEAR}\n\n🗓️ Даты вылета:\n📅 26.12.2026 - 499 $\nТочную сумму и наличие мест подтвердит менеджер`,
      ]);
      // No photo and no PDF until a manager uploads them.
      expect(made.list!.files).toBeUndefined();
      expect(made.showings[0]!.program).toBeNull();
    } finally {
      await pool.end();
    }
  });
});
