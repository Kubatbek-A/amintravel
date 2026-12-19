import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { BOOKING_LINK_STATUSES as CONTRACT_STATUSES, AI_RUN_SOURCES } from '@amin/contracts';
import { runMigrations } from '../src/db/migrate.js';
import { AI_RUN_SOURCES as SCHEMA_SOURCES, BOOKING_LINK_STATUSES } from '../src/db/schema.js';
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

/**
 * The hotels across the suppliers (migration 0040, stage 6, part 5c): the pairs of hotels, the
 * links of a hotel, the page as a source of a description, the key of the hotel of an offer and
 * the passes of the search of links. A database of its own, migrated.
 */
describe('the tables of the hotels', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let kompas: string;
  let crystal: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const { rows } = await client.query<{ code: string; id: string }>(
      'SELECT code, id FROM suppliers ORDER BY env_index',
    );
    kompas = rows.find((row) => row.code === 'kompas')!.id;
    crystal = rows.find((row) => row.code === 'crystalbay')!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('keeps a pair of hotels once — of two suppliers, or a copy under its representative at one — never a hotel under itself', async () => {
    await client.query(
      `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
       VALUES ($1, '70001', $2, '1001', 0.95)`,
      [crystal, kompas],
    );
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70001', $2, '1002', 0.9)`,
          [crystal, kompas],
        ),
      ),
    ).toBe('hotel_matches_supplier_id_external_id_key');
    // A copy of a hotel at Kompas under its representative (stage 6, part 5f) is a pair of the
    // same supplier; a hotel under itself is no pair.
    await client.query(
      `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
       VALUES ($1, '1002', $1, '1001', 1)`,
      [kompas],
    );
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70002', $1, '70002', 0.9)`,
          [crystal],
        ),
      ),
    ).toBe('hotel_matches_self_check');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70003', $2, '1003', 1.5)`,
          [crystal, kompas],
        ),
      ),
    ).toBe('hotel_matches_score_check');
  });

  it('keeps the links of a hotel: a page with its source, a link at Booking.com with its status', async () => {
    const insert = (externalId: string, columns: string, values: string) =>
      client.query(
        `INSERT INTO hotel_links (supplier_id, external_id${columns}) VALUES ($1, $2${values})`,
        [kompas, externalId],
      );
    await insert('1001', '', '');
    const { rows } = await client.query<{ booking_status: string; updated_at: Date }>(
      "SELECT booking_status, updated_at FROM hotel_links WHERE external_id = '1001'",
    );
    expect(rows[0]!.booking_status).toBe('pending');
    expect(
      await brokenConstraint(
        insert('1002', ', page_url', ", 'https://kompastour.com/kg/rus/country/a/b/c/'"),
      ),
    ).toBe('hotel_links_page_check');
    expect(
      await brokenConstraint(
        insert(
          '1002',
          ', page_url, page_source',
          ", 'http://kompastour.com/kg/rus/country/a/b/c/', 'offer'",
        ),
      ),
    ).toBe('hotel_links_page_url_check');
    // A refused page of the site map (stage 10, part 23): its address, its name, when — all or none.
    expect(
      await brokenConstraint(
        insert('1002', ', page_rejected_url', ", 'https://kompastour.com/kg/rus/country/a/b/c/'"),
      ),
    ).toBe('hotel_links_page_rejected_check');
    expect(await brokenConstraint(insert('1003', ', booking_status', ", 'found'"))).toBe(
      'hotel_links_booking_check',
    );
    expect(
      await brokenConstraint(
        insert(
          '1003',
          ', booking_status, booking_url',
          ", 'found', 'https://www.example.com/hotel/cn/x.html'",
        ),
      ),
    ).toBe('hotel_links_booking_url_check');
    await insert(
      '1003',
      ', booking_status, booking_url, page_url, page_source',
      ", 'manual', 'https://www.booking.com/hotel/cn/x.html', 'https://kompastour.com/kg/rus/country/a/b/c/', 'sitemap'",
    );
    // `updated_at` moves with every change (the trigger of migration 0001).
    await client.query(
      "UPDATE hotel_links SET booking_status = 'none', booking_url = NULL, updated_at = now() - interval '1 day' WHERE external_id = '1003'",
    );
    const { rows: changed } = await client.query<{ updated_at: Date }>(
      "SELECT updated_at FROM hotel_links WHERE external_id = '1003'",
    );
    expect(changed[0]!.updated_at.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(BOOKING_LINK_STATUSES).toEqual(CONTRACT_STATUSES);
  });

  it('keeps a description from the page of the hotel with its rooms and notes, and nothing of them for a «none»', async () => {
    await client.query(
      `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, source, rooms, notes)
       VALUES ($1, '1001', 'found', 'У моря.', 'page', '[{"name":"Standard","inRoom":[]}]'::jsonb, 'check in: 14:00')`,
      [kompas],
    );
    const { rows } = await client.query<{ source: string; rooms: unknown; notes: string | null }>(
      "SELECT source, rooms, notes FROM supplier_hotel_details WHERE external_id = '1001'",
    );
    expect(rows[0]).toEqual({
      source: 'page',
      rooms: [{ name: 'Standard', inRoom: [] }],
      notes: 'check in: 14:00',
    });
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, rooms)
           VALUES ($1, '1002', 'none', '[{"name":"X","inRoom":[]}]'::jsonb)`,
          [kompas],
        ),
      ),
    ).toBe('supplier_hotel_details_none_check');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, source)
           VALUES ($1, '1003', 'none', 'site')`,
          [kompas],
        ),
      ),
    ).toBe('supplier_hotel_details_source_check');
    // A row written before the migration reads as the supplier's.
    await client.query(
      `INSERT INTO supplier_hotel_details (supplier_id, external_id, status) VALUES ($1, '1004', 'none')`,
      [kompas],
    );
    const { rows: old } = await client.query<{ source: string; rooms: unknown }>(
      "SELECT source, rooms FROM supplier_hotel_details WHERE external_id = '1004'",
    );
    expect(old[0]).toEqual({ source: 'supplier', rooms: [] });
  });

  it('keeps a pass of the search of a link without a conversation, and the same sources in the contracts', async () => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'hotel_link', 'gpt-6-luna', 'low') RETURNING id`,
    );
    expect(rows).toHaveLength(1);
    // A read of the facts of a hotel (stage 10, part 52): no conversation either.
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'hotel_facts', 'gpt-6-luna', 'low')`,
        ),
      ),
    ).toBeUndefined();
    // 0040 runs again in a test below: its check knows no `hotel_facts`.
    await client.query("DELETE FROM ai_runs WHERE source = 'hotel_facts'");
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'chat', 'gpt-6-luna', 'low')`,
        ),
      ),
    ).toBe('ai_runs_source_conversation_check');
    expect(SCHEMA_SOURCES).toEqual(AI_RUN_SOURCES);
  });

  it('lets an attachment be a photo at a public address without a file of ours (`linked`)', async () => {
    const { rows } = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'attachments' AND column_name = 'source_url'",
    );
    expect(rows).toEqual([{ column_name: 'source_url' }]);
    const { rows: checks } = await client.query<{ conname: string; def: string }>(
      "SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname in ('attachments_status_check', 'attachments_source_url_check', 'attachments_source_url_form_check') ORDER BY conname",
    );
    expect(checks.map((row) => row.conname)).toEqual([
      'attachments_source_url_check',
      'attachments_source_url_form_check',
      'attachments_status_check',
    ]);
    expect(checks.find((row) => row.conname === 'attachments_status_check')!.def).toContain(
      "'linked'",
    );
  });

  it('gives an offer the key of its hotel, empty for an offer stored before', async () => {
    const { rows } = await client.query<{ column_name: string; is_nullable: string }>(
      "SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'offers' AND column_name = 'hotel_key'",
    );
    expect(rows).toEqual([{ column_name: 'hotel_key', is_nullable: 'YES' }]);
  });

  it('runs again over a migrated database without changing it', async () => {
    // The rules of the sales short: run again from an old migration, each of them adds its block
    // once more, and the text of a fresh database would come over the 20 000 characters of a
    // prompt (stage 10, part 52).
    await client.query(
      "UPDATE prompts SET content = 'Свои правила продаж.' WHERE key = 'system.sales' AND active",
    );
    const reopened = await reopenMigrationsFrom(client, '0040_hotels');
    // 0040 to 0066 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
    // part 24: the dates and the airline of the list; part 25: the tone and the short dashes;
    // part 26: the phone of Instagram; part 27: the other dates of the list).
    // And part 29: the account of Instagram (0067); part 30: Kyrgyz, the handoff, the time (0068);
    // part 31: the charters first (0069); part 32b: the look of Instagram (0070); part 32c: the
    // first message with a list (0071); part 34b: the tours of the calendar, the charter and the
    // airline of the sales (0072); part 34c: the new condition of the sales (0073); part 35a: no
    // rating of the guests in the sales (0074); part 35b: «отлично» is no consent, the cities
    // compared (0075); part 36: the limit of a contact in an hour (0076); part 37a: the handoff later, the greeting once (0077); part 38: the language line of the style (0078); part 39: the manner of the sales (0079); part 40: the time of a request (0080); part 41: the extras of the sales (0081); part 42: the data before the search (0082, 0083); part 46: the customers by hand (0084, 0085, 0086, 0087, 0088); part 47: the places of the sales (0089); part 49: the hotels shown (0090), the trace of the calls (0091), the rules said once (0092); part 51: the questions of a flight (0093); part 52: the facts of the hotels (0094), the rules of them (0095), the other dates (0096); part 54: the two numbers (0100); part 55: the term and the phone (0105, 0109); part 59: the som rates of Kompas (0106, 0107); part 60: the price of a scheduled flight (0108); part 63: the favourites (0111); part 56: the usernames (0113, 0114); part 57: the holder of a customer (0115); part 61: the photos of the hotels (0117); part 64: the keys of the numbers (0118); part 69: the photos of Booking.com (0119); part 70: the nights of Booking.com (0120); part 71: the photos in the rules of the sales (0121); part 72: the manager's changes of the photos (0122); part 90: the answers from the sources (0123); part 92: the bed of the only child (0124); part 93: the logic of the dialogue (0125); part 95: the attachments, the lead of a variant chosen (0126); part 97: the excursion tours (0127); part 98: the partner's tours (0128); part 99: the posters of the tours (0129, 0130); part 104: the old marks of the phone (0131); part 106: the mark «Не клиент» (0132); part 107: the follow-ups (0133); part 110: the UAE and the nightly syncs (0134).
    expect(reopened).toBe(85);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 85 });
    const { rows } = await client.query<{ count: string }>(
      'SELECT count(*) FROM hotel_links WHERE booking_status = $1',
      ['manual'],
    );
    expect(rows[0]!.count).toBe('0');
    const { rows: pairs } = await client.query<{ count: string }>(
      'SELECT count(*) FROM hotel_matches',
    );
    expect(pairs[0]!.count).toBe('2');
  });
});
