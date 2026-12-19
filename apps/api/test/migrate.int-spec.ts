import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  MIGRATIONS_FOLDER,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
  runMigrations,
} from '../src/db/migrate.js';
import {
  GREETING_KYRGYZ,
  HANDOFF_LATER,
  HANDOFF_LATER_LINES,
  HANDOFF_LINE,
  HANDOFF_SMOOTH,
  HANDOFF_TERM_LINES,
  INSTAGRAM_LOOK,
  INSTAGRAM_PHONE,
  INSTAGRAM_PHONE_LINES,
  SALES_CHARTER,
  SALES_CHARTER_AIRLINE,
  SALES_CHARTER_AIRLINE_TITLE,
  SALES_DATES_AIRLINE,
  SALES_DATES_SHORT,
  SALES_EXTRAS,
  SALES_EXTRAS_LINES,
  SALES_FLIGHT,
  SALES_FLIGHT_LINES,
  SALES_GDS_PRICE,
  SALES_CHILD_PLACES_LINES,
  SALES_DIALOGUE,
  DIALOGUE_FIXES_LINES,
  SALES_PHOTOS,
  SALES_FACTS,
  SALES_INPUTS,
  SALES_INPUTS_LINES,
  SALES_INPUTS_REST_LINES,
  SALES_SEATS,
  SALES_SEATS_LINES,
  SALES_TRIM_LINES,
  SALES_HOTEL_FACTS,
  SALES_NO_OFFERS_LINES,
  SALES_FIRST_LIST,
  SALES_FLEXIBILITY,
  SALES_MANNER,
  SALES_MANNER_LINES,
  SALES_AGREEMENT_LINES,
  SALES_COMPARE,
  SALES_NEW_CONDITION,
  SALES_NO_RATING,
  SALES_RATING_LINES,
  SALES_TONE,
  SERVICE_HANDOFF,
  STYLE_EMOJI_LINE,
  STYLE_KYRGYZ,
  STYLE_KYRGYZ_LINE,
  STYLE_LANGUAGE_LINE,
  STYLE_ONCE_MIXED,
  STYLE_TIME,
  STYLE_TONE,
} from '../src/ai/prompt-additions.js';

import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo } from './support/migrations.js';

/** The SQLSTATE of the PostgreSQL error behind whatever the runner threw. */
function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof pg.DatabaseError) return current.code;
    current = current.cause;
  }
  return undefined;
}

/** Each test migrates a database of its own, so the order of tests does not matter. */
describe('runMigrations', () => {
  const created: string[] = [];

  async function freshDatabase(): Promise<string> {
    const { name, url } = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(name);
    return url;
  }

  async function query<T extends Record<string, unknown>>(url: string, sql: string): Promise<T[]> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query<T>(sql)).rows;
    } finally {
      await client.end();
    }
  }

  const appliedRows = (url: string) =>
    query<{ count: string }>(
      url,
      `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
    );

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('applies every migration to an empty database and records each one', async () => {
    const url = await freshDatabase();

    const result = await runMigrations(url);

    // Stage 10, part 34b: 0072; part 34c: 0073; part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095, 0096; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(result).toEqual({ applied: 125 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'ai_eval_runs',
      'ai_runs',
      'ai_test_turns',
      'ai_tool_traces',
      'ai_turns',
      'attachments',
      // Stage 10, part 70.
      'booking_photo_nights',
      'channel_events',
      'channel_watch',
      // Stage 10, part 92.
      'conversation_child_beds',
      'conversation_offers',
      'conversations',
      'customer_changes',
      'customer_identities',
      'customer_merges',
      'customer_notes',
      'customer_tags',
      'customers',
      'deal_events',
      'deals',
      'destination_calendar',
      // Migration 0129 (stage 10, part 99): the posters and the files of the excursion tours.
      'excursion_files',
      'excursion_posters',
      // Migration 0127 (stage 10, part 97): the excursion tours.
      'excursion_tour_dates',
      'excursion_tours',
      // Migration 0111 (stage 10, part 63): «Избранное».
      'favourite_searches',
      'favourite_tours',
      'file_removals',
      // Migration 0133 (stage 10, part 107): the calendar of the follow-ups.
      'follow_up_events',
      'follow_ups',
      // Migration 0094 (stage 10, part 52): the facts of the hotels at Booking.com.
      'hotel_facts',
      'hotel_links',
      'hotel_matches',
      'instagram_account',
      'instagram_connect_marks',
      // Migration 0107 (stage 10, part 59): the som rates of Kompas.
      'kgs_rates',
      'knowledge_article_versions',
      'knowledge_articles',
      'lead_events',
      'leads',
      'login_attempts',
      'manager_sessions',
      'managers',
      'media_runs',
      'messages',
      'offers',
      // Stage 10, part 61.
      'priority_hotel_photos',
      // Stage 10, part 69.
      'priority_hotel_reads',
      'priority_hotel_rooms',
      'priority_hotels',
      'prompts',
      'saved_deal_filters',
      'searches',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_errors',
      'supplier_hotel_details',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
      'system_alerts',
      'tool_calls',
      'whatsapp_accounts',
      'whatsapp_contacts',
      'whatsapp_session',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'attachments_set_updated_at',
      'conversations_set_updated_at',
      'customers_set_updated_at',
      'destination_calendar_set_updated_at',
      // Stage 10, part 99.
      'excursion_posters_set_updated_at',
      // Stage 10, part 97.
      'excursion_tours_set_updated_at',
      // Stage 10, part 107.
      'follow_ups_set_updated_at',
      'hotel_facts_set_updated_at',
      'hotel_links_set_updated_at',
      'knowledge_articles_set_updated_at',
      'leads_set_updated_at',
      'managers_set_updated_at',
      'messages_set_updated_at',
      // Stage 10, part 69.
      'priority_hotel_reads_set_updated_at',
      'priority_hotels_set_updated_at',
      'settings_set_updated_at',
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
      'suppliers_set_updated_at',
      'whatsapp_accounts_set_updated_at',
    ]);
    // What the «Диалоги» section and the alerts show is announced when it changes (part 6), and
    // so are the leads (stage 4, part 3).
    const notifying = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_notify_change' ORDER BY tgname",
    );
    expect(notifying.map((row) => row.tgname)).toEqual([
      'attachments_notify_change',
      'channel_watch_notify_change',
      'conversations_notify_change',
      'customer_notes_notify_change',
      'customer_tags_notify_change',
      'deals_notify_change',
      // Stage 10, part 107: the follow-ups, by their customer.
      'follow_ups_notify_change',
      'lead_events_notify_change',
      'leads_notify_change',
      'messages_notify_change',
      'system_alerts_notify_change',
    ]);
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay', 'voyager']);
    // The first version of every prompt, active (stage 4, part 1); the text after a lead has its
    // second (migration 0026, stage 4, part 5); the agency's rules — their first (migration 0029,
    // stage 5, part 1).
    const prompts = await query<{ key: string; version: number; active: boolean }>(
      url,
      'SELECT key, version, active FROM prompts ORDER BY key, version',
    );
    // Migration 0064 (stage 10, part 25): a version of every prompt with a long dash in it.
    expect(prompts).toEqual([
      { key: 'service.after_lead', version: 1, active: false },
      { key: 'service.after_lead', version: 2, active: true },
      { key: 'service.greeting', version: 1, active: false },
      { key: 'service.greeting', version: 2, active: false },
      { key: 'service.greeting', version: 3, active: false },
      // Migration 0068 (stage 10, part 30): the Kyrgyz greeting plain.
      { key: 'service.greeting', version: 4, active: true },
      { key: 'service.handoff', version: 1, active: false },
      { key: 'service.handoff', version: 2, active: false },
      // Migration 0068: the term of the manager's answer, the invitation to write the rest.
      { key: 'service.handoff', version: 3, active: true },
      { key: 'system.agency', version: 1, active: true },
      { key: 'system.channel.instagram', version: 1, active: false },
      { key: 'system.channel.instagram', version: 2, active: false },
      // Migration 0065 (stage 10, part 26): the phone of the customer.
      { key: 'system.channel.instagram', version: 3, active: false },
      // Migration 0070 (stage 10, part 32b): the look of Instagram, no «- » at the start of a line.
      { key: 'system.channel.instagram', version: 4, active: false },
      // Migration 0109 (stage 10, part 55): the phone asked always, twice before a lead without it.
      { key: 'system.channel.instagram', version: 5, active: false },
      // Migration 0126 (stage 10, part 95): a file not read, the variant chosen led to its lead.
      { key: 'system.channel.instagram', version: 6, active: true },
      { key: 'system.channel.whatsapp', version: 1, active: false },
      { key: 'system.channel.whatsapp', version: 2, active: false },
      { key: 'system.channel.whatsapp', version: 3, active: false },
      { key: 'system.channel.whatsapp', version: 4, active: false },
      { key: 'system.channel.whatsapp', version: 5, active: false },
      // Migration 0126 (stage 10, part 95): a file not read, not talked of.
      { key: 'system.channel.whatsapp', version: 6, active: true },
      // Migration 0058 (stage 10, part 12): the first version of the prompt of the handoff.
      { key: 'system.handoff', version: 1, active: false },
      { key: 'system.handoff', version: 2, active: false },
      // Migration 0068: the handoff smooth.
      { key: 'system.handoff', version: 3, active: false },
      // Migration 0077 (stage 10, part 37a): the handoff later, not for one question.
      { key: 'system.handoff', version: 4, active: false },
      // Migration 0105 (stage 10, part 55): the term by reply_promise, 15 minutes.
      { key: 'system.handoff', version: 5, active: false },
      // Migration 0126 (stage 10, part 95): the step to the trip after a question of the company.
      { key: 'system.handoff', version: 6, active: true },
      { key: 'system.role', version: 1, active: false },
      { key: 'system.role', version: 2, active: false },
      // Migration 0058: the active text and the topics it does not discuss.
      { key: 'system.role', version: 3, active: false },
      { key: 'system.role', version: 4, active: true },
      { key: 'system.sales', version: 1, active: false },
      { key: 'system.sales', version: 2, active: false },
      // Migration 0051 (stage 9, part 3).
      { key: 'system.sales', version: 3, active: false },
      // Migration 0056 (stage 10, part 9).
      { key: 'system.sales', version: 4, active: false },
      // Migration 0058: the active text and the order of the questions and the search.
      { key: 'system.sales', version: 5, active: false },
      // Migration 0059 (stage 10, part 19): the budget not asked before the search.
      { key: 'system.sales', version: 6, active: false },
      // Migration 0061 (stage 10, part 22): one question once, the ages taken by assumption.
      { key: 'system.sales', version: 7, active: false },
      // Migration 0063 (stage 10, part 24): the dates and the airline of the list.
      { key: 'system.sales', version: 8, active: false },
      // Migration 0064 (stage 10, part 25): the refusal, the drawbacks of a direction, the photos.
      { key: 'system.sales', version: 9, active: false },
      // Migration 0066 (stage 10, part 27): 2-3 cheapest other dates, not all of them.
      { key: 'system.sales', version: 10, active: false },
      // Migration 0069 (stage 10, part 31): a charter before a scheduled flight.
      { key: 'system.sales', version: 11, active: false },
      // Migration 0071 (stage 10, part 32c): the first message with a list.
      { key: 'system.sales', version: 12, active: false },
      // Migration 0072 (stage 10, part 34b): the charter and the airline asked, a new search.
      { key: 'system.sales', version: 13, active: false },
      // Migration 0073 (stage 10, part 34c): a new search on a new condition.
      { key: 'system.sales', version: 14, active: false },
      // Migration 0074 (stage 10, part 35a): no rating of the guests.
      { key: 'system.sales', version: 15, active: false },
      // Migration 0075 (stage 10, part 35b): «отлично» is no consent, the cities compared.
      { key: 'system.sales', version: 16, active: false },
      // Migration 0079 (stage 10, part 39): the question, the lead, the advice, the pause.
      { key: 'system.sales', version: 17, active: false },
      // Migration 0081 (stage 10, part 41): the total with the extras, the optional ones asked.
      { key: 'system.sales', version: 18, active: false },
      // Migration 0082 (stage 10, part 42): the data before the search, the photos asked.
      { key: 'system.sales', version: 19, active: false },
      // Migration 0089 (stage 10, part 47): the kind of the flight, the places, the excursion.
      { key: 'system.sales', version: 20, active: false },
      // Migration 0092 (stage 10, part 49): the rules said once.
      { key: 'system.sales', version: 21, active: false },
      // Migration 0093 (stage 10, part 51): the questions of a flight.
      { key: 'system.sales', version: 22, active: false },
      // Migration 0095 (stage 10, part 52): the facts of a hotel.
      { key: 'system.sales', version: 23, active: false },
      // Migration 0096 (stage 10, part 52): no offer of other dates.
      { key: 'system.sales', version: 24, active: false },
      // Migration 0108 (stage 10, part 60): the price of a scheduled flight.
      { key: 'system.sales', version: 25, active: false },
      // Migration 0121 (stage 10, part 71): the photos of the hotels and the rooms.
      { key: 'system.sales', version: 26, active: false },
      // Migration 0123 (stage 10, part 90): the answers from the sources.
      { key: 'system.sales', version: 27, active: false },
      // Migration 0124 (stage 10, part 92): the bed of the only child asked before the search.
      { key: 'system.sales', version: 28, active: false },
      // Migration 0125 (stage 10, part 93): the logic of the dialogue.
      { key: 'system.sales', version: 29, active: false },
      // Migration 0126 (stage 10, part 95): a question of reference — of a hotel or a tour.
      { key: 'system.sales', version: 30, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: false },
      // Migration 0064: the tone, the emoji and the short hyphen.
      { key: 'system.style', version: 3, active: false },
      // Migration 0068: plain Kyrgyz, the time and a pause of the conversation.
      { key: 'system.style', version: 4, active: false },
      // Migration 0077 (stage 10, part 37a): the greeting once, two languages, a voice message.
      { key: 'system.style', version: 5, active: false },
      // Migration 0078 (stage 10, part 38): the line of the language of the turn.
      { key: 'system.style', version: 6, active: false },
      // Migration 0126 (stage 10, part 95): one question at the end at most.
      { key: 'system.style', version: 7, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '125' }]);
  });

  it('leaves no connection of its own behind', async () => {
    const url = await freshDatabase();

    await runMigrations(url);

    const sessions = await query<{ count: string }>(
      url,
      "SELECT count(*) AS count FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
    );
    expect(sessions).toEqual([{ count: '0' }]);
  });

  it('gives up, instead of hanging, when a table it needs is locked by another session', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        `LOCK TABLE ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} IN ACCESS EXCLUSIVE MODE`,
      );

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
    } finally {
      await holder.end();
    }
  });

  it('applies the lock timeout to the migration statements themselves', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    // Make the trigger migration and everything after it pending again, then hold a lock its
    // CREATE TRIGGER needs: the run stops there, before the later migrations.
    await query(url, `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id >= 2`);
    await query(url, 'DROP TRIGGER managers_set_updated_at ON managers');
    await query(
      url,
      'DROP TABLE follow_up_events, follow_ups, favourite_tours, favourite_searches, saved_deal_filters, customer_tags, customer_notes, deal_events, prompts, ai_eval_runs, ai_test_turns, tool_calls, ai_tool_traces, ai_runs, ai_turns, conversation_child_beds, conversation_offers, lead_events, leads, deals',
    );
    await query(url, 'DROP TABLE login_attempts');
    await query(url, 'DROP TABLE settings, settings_history');
    await query(url, 'DROP TABLE offers, searches');
    await query(url, 'DROP TABLE supplier_errors');
    await query(
      url,
      'DROP TABLE customer_changes, media_runs, attachments, messages, conversations, customer_identities, customers, channel_events',
    );
    await query(url, 'DROP SCHEMA pgboss CASCADE');
    await query(
      url,
      'DROP TABLE destination_calendar, hotel_facts, hotel_links, hotel_matches, supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, supplier_hotel_details, suppliers',
    );
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE managers IN ROW EXCLUSIVE MODE');

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
      expect(String((failed as Error).message)).toContain('CREATE TRIGGER');
    } finally {
      await holder.end();
    }
  });

  it('reports a connection lost mid-run as an error with its cause, not as a crash', async () => {
    const url = await freshDatabase();

    const failed = await runMigrations(url, {
      onLocked: async () => {
        const admin = new pg.Client({ connectionString: url });
        await admin.connect();
        try {
          await admin.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
          );
        } finally {
          await admin.end();
        }
      },
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failed).toBeInstanceOf(Error);
    expect(pgCode(failed)).toBe('57P01');
    expect(await appliedRows(url).catch(() => 'no table')).toBe('no table');
  });

  it('applies every migration in one transaction: a failure after the pg-boss schema undoes it all', async () => {
    const url = await freshDatabase();
    const folder = await mkdtemp(join(tmpdir(), 'amin-migrations-'));
    try {
      await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journalPath = join(folder, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number; when: number; tag: string }[];
      };
      const last = journal.entries.at(-1)!;
      journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_fails' });
      await writeFile(journalPath, JSON.stringify(journal));
      await writeFile(
        join(folder, '9999_fails.sql'),
        'CREATE TABLE after_pgboss (id int);\n--> statement-breakpoint\nSELECT 1 / 0;',
      );

      const failed = await runMigrations(url, { migrationsFolder: folder }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('22012');
      expect(await appliedRows(url)).toEqual([{ count: '0' }]);
      const left = await query<{ name: string }>(
        url,
        "SELECT tablename AS name FROM pg_tables WHERE schemaname IN ('public', 'pgboss') UNION ALL SELECT nspname FROM pg_namespace WHERE nspname = 'pgboss'",
      );
      expect(left).toEqual([]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('applies nothing the second time', async () => {
    const url = await freshDatabase();
    await runMigrations(url);

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '125' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
    const url = await freshDatabase();
    const order: string[] = [];
    let release = (): void => {};
    const firstIsWorking = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = runMigrations(url, {
      onLocked: async () => {
        order.push('first locked');
        release();
        // Hold the lock longer than the second runner's lock timeout: that timeout applies to
        // the tables a migration touches, never to the wait for this lock.
        await sleep(400);
      },
    });
    await firstIsWorking;
    const second = runMigrations(url, {
      lockTimeout: '100ms',
      onLocked: () => {
        order.push('second locked');
      },
    });

    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 125 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '125' }]);
  });

  it('brings a catalog of 0053 to the regions of its towns, empty until the next sync (stage 10, part 3)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0053_priority_hotels');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(
      url,
      "INSERT INTO supplier_resorts (supplier_id, external_id, country_external_id, name) SELECT id, '95', '17', 'Алания' FROM suppliers WHERE code = 'kompas'",
    );

    // 0054, the line of the beach of part 7 (0055), the sales' budget of part 9 (0056) and the runs
    // of the check of part 10 (0057), the rules in the prompts of part 12 (0058), the budget not
    // asked of part 19 (0059), the regular customers of part 20 (0060), one question once of part
    // 22 (0061), the refused pages of part 23 (0062), the dates and the airline of part 24 (0063),
    // the tone of part 25 (0064), the phone of Instagram of part 26 (0065), the other dates of
    // part 27 (0066).
    // The account of Instagram of part 29 (0067).
    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072; part 34c: 0073; part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095, 0096; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(await runMigrations(url)).toEqual({ applied: 71 });

    expect(
      await query(
        url,
        "SELECT name, region_external_id, region_name, region_latin_name FROM supplier_resorts WHERE external_id = '95'",
      ),
    ).toEqual([
      { name: 'Алания', region_external_id: null, region_name: null, region_latin_name: null },
    ]);
  });

  it('brings the agency hotels of 0054 to the line of the beach, unknown of every row (stage 10, part 7)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0054_resort_regions');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }

    // 0055, the sales' budget of part 9 (0056), the runs of the check of part 10 (0057), the rules
    // in the prompts of part 12 (0058), the budget not asked of part 19 (0059) and the regular
    // customers of part 20 (0060), one question once of part 22 (0061), the refused pages of part
    // 23 (0062), the dates and the airline of part 24 (0063), the tone of part 25 (0064), the phone
    // of Instagram of part 26 (0065), the other dates of part 27 (0066).
    // The account of Instagram of part 29 (0067).
    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072; part 34c: 0073; part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095, 0096; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(await runMigrations(url)).toEqual({ applied: 70 });

    expect(
      await query(
        url,
        'SELECT count(*)::int AS rows, count(beach_line)::int AS lines FROM priority_hotels',
      ),
    ).toEqual([{ rows: 366, lines: 0 }]);
  });

  it('gives every customer «AI не отвечает этому клиенту» off, and 0060 runs again unchanged (stage 10, part 20)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0059_sales_no_budget');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(url, "INSERT INTO customers (name) VALUES ('Айгуль')");

    // 0060, one question once of part 22 (0061), the refused pages of part 23 (0062), the dates
    // and the airline of part 24 (0063), the tone of part 25 (0064) and the phone of Instagram of
    // part 26 (0065), the other dates of part 27 (0066).
    // The account of Instagram of part 29 (0067).
    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072; part 34c: 0073; part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095, 0096; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(await runMigrations(url)).toEqual({ applied: 65 });
    expect(await query(url, 'SELECT name, ai_off FROM customers')).toEqual([
      { name: 'Айгуль', ai_off: false },
    ]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0060_regular_customers.sql'), 'utf8');
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    await query(url, "UPDATE customers SET ai_off = true WHERE name = 'Айгуль'");
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    expect(await query(url, 'SELECT name, ai_off FROM customers')).toEqual([
      { name: 'Айгуль', ai_off: true },
    ]);
  });

  it('gives the links of the hotels no refused page, and 0062 runs again unchanged (stage 10, part 23)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0061_sales_one_question');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(
      url,
      "INSERT INTO hotel_links (supplier_id, external_id, page_url, page_source) SELECT id, '22159', 'https://kompastour.com/kg/rus/country/china/hainan/harman_hotel_sanya/', 'offer' FROM suppliers WHERE code = 'kompas'",
    );
    const rows = () =>
      query(
        url,
        'SELECT external_id, page_source, page_rejected_url, page_rejected_name, page_rejected_at FROM hotel_links',
      );
    const untouched = [
      {
        external_id: '22159',
        page_source: 'offer',
        page_rejected_url: null,
        page_rejected_name: null,
        page_rejected_at: null,
      },
    ];

    // 0062, the dates and the airline of part 24 (0063), the tone of part 25 (0064) and the phone of
    // Instagram of part 26 (0065), the other dates of part 27 (0066).
    // The account of Instagram of part 29 (0067).
    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072; part 34c: 0073; part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095, 0096; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(await runMigrations(url)).toEqual({ applied: 63 });
    expect(await rows()).toEqual(untouched);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0062_page_rejected.sql'), 'utf8');
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    expect(await rows()).toEqual(untouched);
  });

  it('marks the hotels the customers were shown by the numbers of the conversations, and 0090 runs again unchanged (stage 10, part 49)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0089_sales_seats');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    // Two hotels of Kompas: 9001 shown twice (once by its twin of Crystal Bay), 9002 never.
    await query(
      url,
      `WITH k AS (SELECT id FROM suppliers WHERE code = 'kompas'), c AS (SELECT id FROM suppliers WHERE code = 'crystalbay'),
        cu AS (INSERT INTO customers DEFAULT VALUES RETURNING id),
        co AS (INSERT INTO conversations (customer_id, channel, mode) SELECT id, 'whatsapp', 'ai' FROM cu RETURNING id),
        s AS (INSERT INTO searches (query, query_hash, partial, result_count, supplier_results, duration_ms)
          VALUES ('{}', 'migrate-0090', false, 2, '[]', 1) RETURNING id),
        o AS (INSERT INTO offers (search_id, rank, supplier_id, external_offer_id, request, hotel_external_id, hotel_name,
            resort_external_id, resort_name, room, meal, check_in, nights, adults, price, currency, hotel_availability,
            flight_there, flight_back, raw, hotel_key)
          SELECT s.id, n, CASE WHEN n = 1 THEN k.id ELSE c.id END, '0x' || n, '{}', CASE WHEN n = 1 THEN '9001' ELSE '9501' END,
            'Sunny Bay', '50', 'Анталья', 'STD', 'AI', '2026-12-01', 7, 2, 700, 'USD', 'yes', 'yes', 'yes', '{}', k.id::text || ':9001'
          FROM s, k, c, generate_series(1, 2) AS n RETURNING id, rank)
      INSERT INTO conversation_offers (conversation_id, number, offer_id, shown_at)
      SELECT co.id, o.rank, o.id, now() - (o.rank || ' days')::interval FROM co, o`,
    );
    await query(
      url,
      "INSERT INTO hotel_links (supplier_id, external_id) SELECT id, unnest(ARRAY['9001', '9002']) FROM suppliers WHERE code = 'kompas'",
    );

    const upTo0090 = await migrationsUpTo('0090_hotel_links_shown');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0090.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0090.remove();
    }
    const rows = () =>
      query<{ external_id: string; shown: boolean; days: number | null; shown_count: number }>(
        url,
        'SELECT external_id, shown_at IS NOT NULL AS shown, round(extract(epoch FROM now() - shown_at) / 86400)::int AS days, shown_count FROM hotel_links ORDER BY external_id',
      );
    const marked = [
      { external_id: '9001', shown: true, days: 1, shown_count: 2 },
      { external_id: '9002', shown: false, days: null, shown_count: 0 },
    ];
    expect(await rows()).toEqual(marked);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0090_hotel_links_shown.sql'), 'utf8');
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    expect(await rows()).toEqual(marked);
  });

  it('keeps the facts of a hotel at Booking.com apart, one a hotel and a source, gone with the hotel; a read is a pass of its own; 0094 runs again unchanged (stage 10, part 52)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0092_sales_trim');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const upTo0094 = await migrationsUpTo('0094_hotel_facts');
    try {
      // 0093 (part 51) and 0094.
      expect(await runMigrations(url, { migrationsFolder: upTo0094.folder })).toEqual({
        applied: 2,
      });
    } finally {
      await upTo0094.remove();
    }
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    /** The constraint a statement breaks; undefined — none. */
    const brokenConstraint = async (work: Promise<unknown>): Promise<string | undefined> => {
      try {
        await work;
        return undefined;
      } catch (error) {
        if (error instanceof pg.DatabaseError) return error.constraint;
        throw error;
      }
    };
    try {
      const { rows: hotels } = await client.query<{ id: string }>(
        "INSERT INTO hotel_links (supplier_id, external_id, booking_status, booking_url) SELECT id, '9001', 'found', 'https://www.booking.com/hotel/th/cape-dara-resort.html' FROM suppliers WHERE code = 'kompas' RETURNING id",
      );
      const hotel = hotels[0]!.id;
      const insert = (values: string) =>
        brokenConstraint(
          client.query(
            `INSERT INTO hotel_facts (hotel_link_id, source, status, page_url, facts, answer, seen, read_at) VALUES ${values}`,
            [hotel],
          ),
        );
      const page = "'https://www.booking.com/hotel/th/cape-dara-resort.html'";
      expect(
        await insert(
          `($1, 'booking', 'found', ${page}, '{"beachfront": true}', '{}', '{"results": [], "evidence": []}', now())`,
        ),
      ).toBeUndefined();
      expect(await insert(`($1, 'booking', 'empty', ${page}, '{}', null, '{}', now())`)).toBe(
        'hotel_facts_hotel_link_id_source_key',
      );
      await client.query('DELETE FROM hotel_facts');
      expect(await insert(`($1, 'tripadvisor', 'found', ${page}, '{}', null, '{}', now())`)).toBe(
        'hotel_facts_source_check',
      );
      expect(await insert(`($1, 'booking', 'maybe', ${page}, '{}', null, '{}', now())`)).toBe(
        'hotel_facts_status_check',
      );
      expect(
        await insert(
          `($1, 'booking', 'found', 'https://example.com/hotel/th/x.html', '{}', null, '{}', now())`,
        ),
      ).toBe('hotel_facts_page_url_check');
      expect(
        await insert(`($1, 'booking', 'found', ${page}, '{}', repeat('a', 20001), '{}', now())`),
      ).toBe('hotel_facts_answer_check');
      expect(
        await brokenConstraint(
          client.query(
            "INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'hotel_facts', 'gpt-6-luna', 'low')",
          ),
        ),
      ).toBeUndefined();

      await insert(`($1, 'booking', 'found', ${page}, '{}', null, '{}', now())`);
      const sql = await readFile(join(MIGRATIONS_FOLDER, '0094_hotel_facts.sql'), 'utf8');
      for (const statement of sql.split('--> statement-breakpoint')) await client.query(statement);
      expect((await client.query('SELECT 1 FROM hotel_facts')).rows).toHaveLength(1);
      // Gone with the row of the hotel.
      await client.query('DELETE FROM hotel_links');
      expect((await client.query('SELECT 1 FROM hotel_facts')).rows).toHaveLength(0);
    } finally {
      await client.end();
    }
  });

  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
    // Drizzle applies only a migration dated after the newest row of the table: one dated earlier
    // than a migration before it is skipped for good wherever that one was applied first.
    const journal = JSON.parse(
      await readFile(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
    ) as { entries: { when: number; tag: string }[] };
    const late = journal.entries.filter(
      (entry, at) => at > 0 && entry.when <= journal.entries[at - 1]!.when,
    );
    expect(late.map((entry) => entry.tag)).toEqual([]);
    // In the past: a migration generated next is dated after every one of them.
    expect(Math.max(...journal.entries.map((entry) => entry.when))).toBeLessThan(Date.now());
  });

  it('brings a database of 0050 with an administrator’s versions to 0052 (stage 9, part 3, as production stands)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0050_prompts_by_channel');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    // Production: the sales of 0050 active after versions an administrator made and left; an open
    // alert of a kind of before.
    const [of0050] = await query<{ content: string }>(
      url,
      "SELECT content FROM prompts WHERE key = 'system.sales' AND active",
    );
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 3, 'Свои правила 1', false), ('system.sales', 4, 'Свои правила 2', false), ('system.sales', 5, 'Свои правила 3', false), ('system.sales', 6, $1, true)",
        [of0050!.content],
      );
      await client.query(
        "INSERT INTO system_alerts (kind, code, value) VALUES ('dead_letter', 'ai.reply', 2)",
      );
    } finally {
      await client.end();
    }

    // 0051, 0052, the table of stage 10, part 1 (0053), the regions of part 3 (0054) and the line
    // of the beach of part 7 (0055), the sales' budget of part 9 (0056), the runs of the check of
    // part 10 (0057), the rules in the prompts of part 12 (0058), the budget not asked of part 19
    // (0059), the regular customers of part 20 (0060), one question once of part 22 (0061), the
    // refused pages of part 23 (0062), the dates and the airline of part 24 (0063), the tone of
    // part 25 (0064), the phone of Instagram of part 26 (0065), the other dates of part 27 (0066).
    // The account of Instagram of part 29 (0067).
    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072; part 34c: 0073; part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095, 0096; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(await runMigrations(url)).toEqual({ applied: 74 });

    const all = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
    );
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; 0071 (part 32c):
    // that text and the block of the first message; 0072 (part 34b): that text, the line of the
    // airline asked replaced; 0073 (part 34c): that text and the block of the new condition;
    // 0074 (part 35a): that text, the lines of the rating changed, and the block of the rating;
    // 0075 (part 35b): that text, the lines of the name and of «подумаю» changed, and the block of
    // the comparison of the cities; before them — as was.
    // 0079 (part 39): that text, six lines changed, and the block of the manner — over the text of
    // the server (its 20th version); taken off the list, the checks below read the versions before.
    // 0126 (part 95): that text, rule 6 of a question of reference of a hotel or a tour.
    const [salesWas, salesNow] = DIALOGUE_FIXES_LINES.at(-1)!;
    const reference = all.pop()!;
    expect(reference).toMatchObject({ version: 34, active: true });
    expect(reference.content).toBe(all.at(-1)!.content.replace(salesWas, salesNow));
    // 0125 (part 93): that text and the block of the logic of the dialogue.
    const dialogue = all.pop()!;
    expect(dialogue).toMatchObject({ version: 33, active: false });
    expect(dialogue.content).toBe(`${all.at(-1)!.content}\n\n${SALES_DIALOGUE}`);
    // 0124 (part 92): that text, the line of the bed of a child said anew.
    const places = all.pop()!;
    expect(places).toMatchObject({ version: 32, active: false });
    expect(places.content).toBe(
      SALES_CHILD_PLACES_LINES.reduce(
        (content, [was, now]) => content.replace(was, now),
        all.at(-1)!.content,
      ),
    );
    // 0123 (part 90): that text and the block of the answers from the sources.
    const sources = all.pop()!;
    expect(sources).toMatchObject({ version: 31, active: false });
    expect(sources.content).toBe(`${all.at(-1)!.content}\n\n${SALES_FACTS}`);
    // 0121 (part 71): that text and the block of the photos of the hotels and the rooms.
    const photos = all.pop()!;
    expect(photos).toMatchObject({ version: 30, active: false });
    expect(photos.content).toBe(`${all.at(-1)!.content}\n\n${SALES_PHOTOS}`);
    // 0108 (part 60): that text and the block of the price of a scheduled flight.
    const gds = all.pop()!;
    expect(gds).toMatchObject({ version: 29, active: false });
    expect(gds.content).toBe(`${all.at(-1)!.content}\n\n${SALES_GDS_PRICE}`);
    // 0096 (part 52): that text, the line of the other dates changed.
    const noOffers = all.pop()!;
    expect(noOffers).toMatchObject({ version: 28, active: false });
    expect(noOffers.content).toBe(
      SALES_NO_OFFERS_LINES.reduce(
        (text, [was, now]) => text.replace(was, () => now),
        all.at(-1)!.content,
      ),
    );
    // 0095 (part 52): that text and the block of the facts of a hotel.
    const facts = all.pop()!;
    expect(facts).toMatchObject({ version: 27, active: false });
    expect(facts.content).toBe(`${all.at(-1)!.content}\n\n${SALES_HOTEL_FACTS}`);
    // 0093 (part 51): that text, the line of the time of a regular flight changed, and the block
    // of the questions of a flight.
    const flight = all.pop()!;
    expect(flight).toMatchObject({ version: 26, active: false });
    expect(flight.content).toBe(
      `${SALES_FLIGHT_LINES.reduce((text, [was, now]) => text.replace(was, () => now), all.at(-1)!.content)}\n\n${SALES_FLIGHT}`,
    );
    // 0092 (part 49): that text, the lines said elsewhere gone, the others shorter.
    const trimmed = all.pop()!;
    expect(trimmed).toMatchObject({ version: 25, active: false });
    expect(trimmed.content).toBe(
      SALES_TRIM_LINES.reduce(
        (text, [was, now]) => text.replace(was, () => now),
        all.at(-1)!.content,
      ),
    );
    // 0089 (part 47): that text, the lines of regular_flight changed, and the block of the places.
    const seats = all.pop()!;
    expect(seats).toMatchObject({ version: 24, active: false });
    expect(seats.content).toBe(
      `${SALES_SEATS_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_SEATS}`,
    );
    // 0082 (part 42): that text, the line of the rooms changed, and the block of the data.
    const inputs = all.pop()!;
    expect(inputs).toMatchObject({ version: 23, active: false });
    expect(inputs.content).toBe(
      `${SALES_INPUTS_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_INPUTS}`,
    );
    // 0081 (part 41): that text, the line of the extras changed, and the block of the extras.
    const extras = all.pop()!;
    expect(extras).toMatchObject({ version: 22, active: false });
    expect(extras.content).toBe(
      `${SALES_EXTRAS_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_EXTRAS}`,
    );
    const manner = all.pop()!;
    expect(manner).toMatchObject({ version: 21, active: false });
    expect(manner.content).toBe(
      `${SALES_MANNER_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_MANNER}`,
    );
    expect(all.at(-1)).toMatchObject({ version: 20, active: false });
    for (const [was] of SALES_AGREEMENT_LINES) expect(all.at(-2)!.content).toContain(was);
    expect(all.at(-1)!.content).toBe(
      `${SALES_AGREEMENT_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-2)!.content)}\n\n${SALES_COMPARE}`,
    );
    expect(all.at(-1)!.content).not.toMatch(/спроси одним вопросом, что смущает/iu);
    expect(all.at(-2)).toMatchObject({ version: 19, active: false });
    expect(all.at(-2)!.content).toBe(
      `${SALES_RATING_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-3)!.content)}\n\n${SALES_NO_RATING}`,
    );
    expect(all.at(-2)!.content.replace(SALES_NO_RATING, '')).not.toMatch(
      /оценк|отзыв|рейтинг|Booking/iu,
    );
    expect(all.at(-3)).toMatchObject({ version: 18, active: false });
    expect(all.at(-3)!.content).toBe(`${all.at(-4)!.content}\n\n${SALES_NEW_CONDITION}`);
    expect(all.at(-4)).toMatchObject({ version: 17, active: false });
    expect(all.at(-4)!.content).toBe(
      all.at(-5)!.content.replace(SALES_CHARTER_AIRLINE[0], SALES_CHARTER_AIRLINE[1]),
    );
    expect(all.at(-4)!.content).not.toBe(all.at(-5)!.content);
    expect(all.at(-5)).toMatchObject({ version: 16, active: false });
    expect(all.at(-5)!.content).toBe(`${all.at(-6)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-6)).toMatchObject({ version: 15, active: false });
    expect(all.at(-6)!.content).toBe(`${all.at(-7)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -6);
    expect(sales.map(({ version, active }) => ({ version, active }))).toEqual([
      { version: 1, active: false },
      { version: 2, active: false },
      { version: 3, active: false },
      { version: 4, active: false },
      { version: 5, active: false },
      { version: 6, active: false },
      { version: 7, active: false },
      { version: 8, active: false },
      // 0058 (stage 10, part 12): the text of 0056 and the block of the moved rules.
      { version: 9, active: false },
      // 0059 (stage 10, part 19): that text, the budget not asked before the search.
      { version: 10, active: false },
      // 0061 (stage 10, part 22): that text and the block «Один вопрос — один раз».
      { version: 11, active: false },
      // 0063 (stage 10, part 24): that text and the block «Даты и авиакомпания списка».
      { version: 12, active: false },
      // 0064 (stage 10, part 25): that text with short dashes and the block of the refusal.
      { version: 13, active: false },
      // 0066 (stage 10, part 27): that text, 2-3 cheapest other dates.
      { version: 14, active: false },
    ]);
    expect(sales.at(-8)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-6)!
        .content.startsWith(
          `${sales.at(-7)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-6)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-4)!.content).toBe(`${sales.at(-5)!.content}\n\n${SALES_FLEXIBILITY}`);
    expect(sales.at(-3)!.content).toBe(`${sales.at(-4)!.content}\n\n${SALES_DATES_AIRLINE}`);
    expect(sales.at(-2)!.content).toBe(
      `${sales.at(-3)!.content}\n\n${SALES_TONE}`.replace(/[—–]/gu, '-'),
    );
    expect(sales.at(-1)!.content).toBe(
      sales.at(-2)!.content.replace(SALES_DATES_SHORT[0], SALES_DATES_SHORT[1]),
    );
    expect(sales.at(-1)!.content).not.toBe(sales.at(-2)!.content);
    expect(sales.at(-1)!.content).toContain(
      'Нужны три вещи: куда, когда (даты или месяц) и кто едет',
    );
    expect(sales.at(-1)!.content).not.toContain('спроси бюджет');
    expect(sales.at(-1)!.content).toContain('1 бюджетный, 2 средних и 2 выше среднего');
    expect(sales.at(-1)!.content).not.toContain('не спрашивай про звёзды и бюджет заранее');
    expect(sales.at(-1)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    expect(
      await query(url, "SELECT kind FROM system_alerts WHERE kind = 'dead_letter'"),
    ).toHaveLength(1);
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '125' }]);
  });

  it('adds the moved rules once: 0058 run again keeps the versions, an owner’s text is kept (stage 10, part 12)', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      // An administrator's text of the style, active, without the block.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.style'");
      // The style's third version is of 0064 (stage 10, part 25), its fourth of 0068 (part 30),
      // its fifth of 0077 (part 37a), its sixth of 0078 (part 38), its seventh of 0126 (part 95).
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 8, 'Свой стиль', true)",
      );
      const sql = await readFile(join(MIGRATIONS_FOLDER, '0058_rules_to_prompts.sql'), 'utf8');
      for (let run = 0; run < 2; run += 1) {
        for (const statement of sql.split('--> statement-breakpoint'))
          await client.query(statement);
      }
    } finally {
      await client.end();
    }
    const rows = await query<{ key: string; version: number; active: boolean; content: string }>(
      url,
      "SELECT key, version, active, content FROM prompts WHERE key IN ('system.style', 'system.handoff', 'system.sales') ORDER BY key, version",
    );
    expect(rows.map(({ key, version, active }) => `${key} ${version} ${active}`)).toEqual([
      'system.handoff 1 false',
      'system.handoff 2 false',
      'system.handoff 3 false',
      // 0077 (stage 10, part 37a).
      'system.handoff 4 false',
      // 0105 (stage 10, part 55).
      'system.handoff 5 false',
      // 0126 (stage 10, part 95).
      'system.handoff 6 true',
      'system.sales 1 false',
      'system.sales 2 false',
      'system.sales 3 false',
      'system.sales 4 false',
      'system.sales 5 false',
      'system.sales 6 false',
      'system.sales 7 false',
      'system.sales 8 false',
      'system.sales 9 false',
      'system.sales 10 false',
      // 0069 (stage 10, part 31).
      'system.sales 11 false',
      // 0071 (stage 10, part 32c).
      'system.sales 12 false',
      // 0072 (stage 10, part 34b).
      'system.sales 13 false',
      // 0073 (stage 10, part 34c).
      'system.sales 14 false',
      // 0074 (stage 10, part 35a).
      'system.sales 15 false',
      // 0075 (stage 10, part 35b).
      'system.sales 16 false',
      // 0079 (stage 10, part 39).
      'system.sales 17 false',
      // 0081 (stage 10, part 41).
      'system.sales 18 false',
      // 0082 (stage 10, part 42).
      'system.sales 19 false',
      // 0089 (stage 10, part 47).
      'system.sales 20 false',
      // 0092 (stage 10, part 49).
      'system.sales 21 false',
      // 0093 (stage 10, part 51).
      'system.sales 22 false',
      // 0095 (stage 10, part 52).
      'system.sales 23 false',
      // 0096 (stage 10, part 52).
      'system.sales 24 false',
      // 0108 (stage 10, part 60).
      'system.sales 25 false',
      // 0121 (stage 10, part 71).
      'system.sales 26 false',
      // 0123 (stage 10, part 90).
      'system.sales 27 false',
      // 0124 (stage 10, part 92).
      'system.sales 28 false',
      // 0125 (stage 10, part 93).
      'system.sales 29 false',
      // 0126 (stage 10, part 95).
      'system.sales 30 true',
      'system.style 1 false',
      'system.style 2 false',
      'system.style 3 false',
      'system.style 4 false',
      // 0077 (stage 10, part 37a).
      'system.style 5 false',
      // 0078 (stage 10, part 38).
      'system.style 6 false',
      // 0126 (stage 10, part 95).
      'system.style 7 false',
      'system.style 8 false',
      'system.style 9 true',
    ]);
    expect(
      rows.at(-1)!.content.startsWith('Свой стиль\n\nЯзык ответа и проверка перед отправкой.\n'),
    ).toBe(true);
  });

  it('takes the budget asked before the search away once: 0059 run again keeps the versions, an owner’s text is kept (stage 10, part 19)', async () => {
    const url = await freshDatabase();
    // As 0059 left it: the versions of the sales after it are of 0061 (stage 10, part 22).
    const upTo0059 = await migrationsUpTo('0059_sales_no_budget');
    try {
      await runMigrations(url, { migrationsFolder: upTo0059.folder });
    } finally {
      await upTo0059.remove();
    }
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0059_sales_no_budget.sql'), 'utf8');
    const run0059 = async (client: pg.Client) => {
      for (const statement of sql.split('--> statement-breakpoint')) await client.query(statement);
    };
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const [, , , , fifth, sixth] = await sales();
    // 0059: the fifth (0058) with the phrases that ask the budget replaced.
    expect(sixth).toMatchObject({ version: 6, active: true });
    expect(fifth!.content).toContain('До поиска спроси бюджет на всех');
    expect(fifth!.content).toContain(
      '— Не хватает только бюджета — один короткий вопрос, потом поиск.',
    );
    for (const gone of [
      'спроси бюджет',
      'Не хватает только бюджета',
      'нет ответа о бюджете',
      'Перед поиском отеля по названию',
    ]) {
      expect(sixth!.content).not.toContain(gone);
    }
    expect(sixth!.content).toContain(
      'Что клиент уже сказал — не переспрашивай. Как только они известны — сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай.',
    );
    expect(sixth!.content).toContain(
      '\n— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.\n— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.\n— До поиска не спрашивай о кровати ребёнку',
    );
    // «Дорого» asks the budget, as before.
    expect(sixth!.content).toContain('Если бюджет не назван — спроси его одним вопросом.');

    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      // Run again: nothing new.
      await run0059(client);
      expect((await sales()).map(({ version, active }) => `${version} ${active}`)).toEqual([
        '1 false',
        '2 false',
        '3 false',
        '4 false',
        '5 false',
        '6 true',
      ]);
      // An administrator's text without the phrases: left as it is.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 7, 'Свои правила продаж.', true)",
      );
      await run0059(client);
      expect((await sales()).at(-1)).toEqual({
        version: 7,
        active: true,
        content: 'Свои правила продаж.',
      });
      // An administrator's text with one of them: a version of it with the phrase replaced.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 8, $1, true)",
        ['Свои правила.\n— Не хватает только бюджета — один короткий вопрос, потом поиск.'],
      );
      await run0059(client);
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-2)).toEqual([
      {
        version: 8,
        active: false,
        content: 'Свои правила.\n— Не хватает только бюджета — один короткий вопрос, потом поиск.',
      },
      {
        version: 9,
        active: true,
        content:
          'Свои правила.\n— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.',
      },
    ]);
  });

  it('adds «Один вопрос — один раз» to the active sales once: 0061 run again keeps the versions, an owner’s text gets it too (stage 10, part 22)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0060_regular_customers');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0059 = (await sales()).at(-1)!;
    expect(of0059).toMatchObject({ version: 6, active: true });

    // 0061 alone: the versions of the sales after it are of 0063 (stage 10, part 24).
    const upTo0061 = await migrationsUpTo('0061_sales_one_question');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0061.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0061.remove();
    }
    expect((await sales()).slice(-2)).toEqual([
      { ...of0059, active: false },
      { version: 7, active: true, content: `${of0059.content}\n\n${SALES_FLEXIBILITY}` },
    ]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0061_sales_one_question.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0061 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0061();
      expect(await sales()).toHaveLength(7);
      // An administrator's text: the block at its end, as 0058 did.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 8, 'Свои правила продаж.', true)",
      );
      await run0061();
      await run0061();
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-2)).toEqual([
      { version: 8, active: false, content: 'Свои правила продаж.' },
      { version: 9, active: true, content: `Свои правила продаж.\n\n${SALES_FLEXIBILITY}` },
    ]);
  });

  it('adds «Даты и авиакомпания списка» to the active sales once: 0063 run again keeps the versions, an owner’s text gets it too (stage 10, part 24)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0062_page_rejected');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0061 = (await sales()).at(-1)!;
    expect(of0061).toMatchObject({ version: 7, active: true });

    // 0063 alone: the versions of the sales after it are of 0064 (stage 10, part 25).
    const upTo0063 = await migrationsUpTo('0063_sales_dates_airline');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0063.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0063.remove();
    }
    expect((await sales()).slice(-2)).toEqual([
      { ...of0061, active: false },
      { version: 8, active: true, content: `${of0061.content}\n\n${SALES_DATES_AIRLINE}` },
    ]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0063_sales_dates_airline.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0063 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0063();
      expect(await sales()).toHaveLength(8);
      // An administrator's text: the block at its end, as 0061 did.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 9, 'Свои правила продаж.', true)",
      );
      await run0063();
      await run0063();
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-2)).toEqual([
      { version: 9, active: false, content: 'Свои правила продаж.' },
      { version: 10, active: true, content: `Свои правила продаж.\n\n${SALES_DATES_AIRLINE}` },
    ]);
  });

  it('makes the dashes of every active prompt short and adds the tone once: 0064 run again changes nothing, an owner’s texts get it too (stage 10, part 25)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0063_sales_dates_airline');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const count = async () =>
      (await query<{ count: string }>(url, 'SELECT count(*) AS count FROM prompts'))[0]!.count;
    const of0063 = await active();

    // 0064 alone: the next version of the channel of Instagram is of 0065 (stage 10, part 26).
    const upTo0064 = await migrationsUpTo('0064_tone_short_dash');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0064.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0064.remove();
    }

    const short = (text: string) => text.replace(/[—–]/gu, '-');
    const expected = of0063.map(({ key, version, content }) => {
      const text = short(
        key === 'system.style'
          ? `${content.replace(STYLE_EMOJI_LINE, '')}\n\n${STYLE_TONE}`
          : key === 'system.sales'
            ? `${content}\n\n${SALES_TONE}`
            : key === 'system.handoff'
              ? content.replace(
                  'предложи фото (ссылка',
                  'предложи фото, если send_hotel_photos не ответил none (ссылка',
                )
              : content,
      );
      return text === content
        ? { key, version, content }
        : { key, version: version + 1, content: text };
    });
    expect(await active()).toEqual(expected);
    // Every prompt but the agency's rules and the text after a lead had a long dash.
    expect(
      expected
        .filter((row, at) => row.version !== of0063[at]!.version)
        .map((row) => row.key)
        .sort(),
    ).toEqual([
      'service.greeting',
      'service.handoff',
      'system.channel.instagram',
      'system.channel.whatsapp',
      'system.handoff',
      'system.role',
      'system.sales',
      'system.style',
    ]);
    for (const row of await active()) expect(row.content).not.toMatch(/[—–]/u);
    expect(expected.find((row) => row.key === 'system.handoff')!.content).toContain(
      'предложи фото, если send_hotel_photos не ответил none',
    );
    expect(expected.find((row) => row.key === 'system.style')!.content).not.toContain('Эмодзи');
    expect(expected.find((row) => row.key === 'system.channel.instagram')!.content).toContain(
      'короткими пунктами со знаком «- »',
    );

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0064_tone_short_dash.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0064 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const rows = await count();
      await run0064();
      expect(await count()).toBe(rows);
      // An administrator's texts: the dashes short, the style without its line of the emoji, the
      // blocks at the end.
      await client.query(
        "UPDATE prompts SET active = false WHERE key IN ('system.style', 'system.sales', 'system.agency')",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 10, $1, true), ('system.sales', 20, 'Свои правила продаж.', true), ('system.agency', 10, 'Офис — в Бишкеке, 9–18.', true)",
        [`Свой стиль — коротко.${STYLE_EMOJI_LINE}`],
      );
      await run0064();
      await run0064();
    } finally {
      await client.end();
    }
    expect(
      (await active()).filter((row) =>
        ['system.agency', 'system.sales', 'system.style'].includes(row.key),
      ),
    ).toEqual([
      { key: 'system.agency', version: 11, content: 'Офис - в Бишкеке, 9-18.' },
      { key: 'system.sales', version: 21, content: `Свои правила продаж.\n\n${SALES_TONE}` },
      { key: 'system.style', version: 11, content: `Свой стиль - коротко.\n\n${STYLE_TONE}` },
    ]);
  });

  it('adds the phone of the customer to the channel of Instagram once: 0065 run again changes nothing, an owner’s text gets it too (stage 10, part 26)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0064_tone_short_dash');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const instagram = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.channel.instagram' ORDER BY version",
      );
    const of0064 = await active();
    expect(of0064.find((row) => row.key === 'system.channel.instagram')!.version).toBe(2);

    // 0065 alone: the next version of the sales is of 0066 (stage 10, part 27).
    const upTo0065 = await migrationsUpTo('0065_instagram_phone');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0065.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0065.remove();
    }

    // The channel of Instagram alone: its text, a blank line and the block.
    expect(await active()).toEqual(
      of0064.map((row) =>
        row.key === 'system.channel.instagram'
          ? { key: row.key, version: 3, content: `${row.content}\n\n${INSTAGRAM_PHONE}` }
          : row,
      ),
    );

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0065_instagram_phone.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0065 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0065();
      expect(await instagram()).toHaveLength(3);
      // An administrator's text: the block at its end.
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.channel.instagram', 4, 'Свой текст Instagram.', true)",
      );
      await run0065();
      await run0065();
      // No active text at all: nothing is added.
      const versions = (await instagram()).length;
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await run0065();
      expect(await instagram()).toHaveLength(versions);
      expect((await instagram()).some((row) => row.active)).toBe(false);
    } finally {
      await client.end();
    }
    expect((await instagram()).slice(-2)).toEqual([
      { version: 4, active: false, content: 'Свой текст Instagram.' },
      { version: 5, active: false, content: `Свой текст Instagram.\n\n${INSTAGRAM_PHONE}` },
    ]);
  });

  it('names 2-3 cheapest other dates once: 0066 run again changes nothing, an owner’s text is kept or gets it (stage 10, part 27)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0065_instagram_phone');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const [was, now] = SALES_DATES_SHORT;
    const of0065 = await active();
    const sales0065 = of0065.find((row) => row.key === 'system.sales')!;
    expect(sales0065.version).toBe(9);
    expect(sales0065.content).toContain(was);

    // 0066 and the account of Instagram of part 29 (0067); the texts of part 30 (0068) not yet.
    const upTo0067 = await migrationsUpTo('0067_instagram_account');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0067.folder })).toEqual({
        applied: 2,
      });
    } finally {
      await upTo0067.remove();
    }

    // The sales alone: the line replaced, once.
    expect(await active()).toEqual(
      of0065.map((row) =>
        row.key === 'system.sales'
          ? { key: row.key, version: 10, content: row.content.replace(was, now) }
          : row,
      ),
    );
    const replaced = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(replaced.split(now)).toHaveLength(2);
    expect(replaced).not.toContain(was);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0066_sales_dates_short.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0066 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0066();
      expect(await sales()).toHaveLength(10);
      // An administrator's text without the line: left as it is.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 11, 'Свои правила продаж.', true)",
      );
      await run0066();
      expect(await sales()).toHaveLength(11);
      // An administrator's text with the line: a version of it with the line replaced, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 12, $1, true)",
        [`Свои правила.\n${was}`],
      );
      await run0066();
      await run0066();
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-3)).toEqual([
      { version: 11, active: false, content: 'Свои правила продаж.' },
      { version: 12, active: false, content: `Свои правила.\n${was}` },
      { version: 13, active: true, content: `Свои правила.\n${now}` },
    ]);
  });

  it('makes Kyrgyz plain, the handoff smooth and tells the time once: 0068 run again changes nothing, an owner’s text is kept or gets the blocks (stage 10, part 30)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0067_instagram_account');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const versions = () =>
      query<{ key: string; version: number; active: boolean; content: string }>(
        url,
        "SELECT key, version, active, content FROM prompts WHERE key IN ('system.style', 'system.handoff', 'service.greeting', 'service.handoff') ORDER BY key, version",
      );
    const of0067 = await active();
    const textOf = (key: string) => of0067.find((row) => row.key === key)!.content;
    expect(textOf('system.style')).toContain(STYLE_KYRGYZ_LINE);
    expect(textOf('system.handoff')).toContain(HANDOFF_LINE[0]);
    expect(textOf('service.greeting')).toContain(GREETING_KYRGYZ[0]);
    expect(textOf('service.handoff')).toBe(SERVICE_HANDOFF[0]);

    // 0068 alone (stage 10, part 32b: the migrations after it change other texts).
    const upTo0068 = await migrationsUpTo('0068_kyrgyz_handoff_time');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0068.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0068.remove();
    }

    // The four keys, a version each; the others as they were.
    const expected = of0067.map((row) => {
      const next = (content: string) => ({ ...row, version: row.version + 1, content });
      switch (row.key) {
        case 'system.style':
          return next(
            `${row.content.replace(STYLE_KYRGYZ_LINE, '')}\n\n${STYLE_KYRGYZ}\n\n${STYLE_TIME}`,
          );
        case 'system.handoff':
          return next(`${row.content.replace(...HANDOFF_LINE)}\n\n${HANDOFF_SMOOTH}`);
        case 'service.greeting':
          return next(row.content.replace(...GREETING_KYRGYZ));
        case 'service.handoff':
          return next(SERVICE_HANDOFF[1]);
        default:
          return row;
      }
    });
    expect(await active()).toEqual(expected);
    const style = expected.find((row) => row.key === 'system.style')!.content;
    expect(style).not.toContain('По-кыргызски - так же');
    expect(style.split('По-кыргызски (дополнение к правилам выше).')).toHaveLength(2);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0068_kyrgyz_handoff_time.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0068 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await versions();
      await run0068();
      expect(await versions()).toEqual(once);
      // An administrator's texts: a greeting without the phrase is kept, a style gets the blocks once.
      await client.query(
        "UPDATE prompts SET active = false WHERE key IN ('system.style', 'service.greeting')",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 10, 'Свой стиль.', true), ('service.greeting', 10, 'Своё приветствие.', true)",
      );
      await run0068();
      await run0068();
    } finally {
      await client.end();
    }
    expect(await active()).toEqual(
      expected.map((row) =>
        row.key === 'system.style'
          ? {
              key: row.key,
              version: 11,
              content: `Свой стиль.\n\n${STYLE_KYRGYZ}\n\n${STYLE_TIME}`,
            }
          : row.key === 'service.greeting'
            ? { key: row.key, version: 10, content: 'Своё приветствие.' }
            : row,
      ),
    );
  });

  it('adds the block of the charters to the active sales once: 0069 run again changes nothing, an owner’s text gets it (stage 10, part 31)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0068_kyrgyz_handoff_time');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0068 = (await sales()).find((row) => row.active)!;
    expect(of0068.content).not.toContain('Чартер и регулярный рейс');

    // 0069 alone (stage 10, part 32b: the migrations after it change other texts).
    const upTo0069 = await migrationsUpTo('0069_sales_charter_first');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0069.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0069.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      {
        version: of0068.version + 1,
        active: true,
        content: `${of0068.content}\n\n${SALES_CHARTER}`,
      },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0069_sales_charter_first.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0069 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0069();
      expect(await sales()).toEqual(after);
      // An administrator's text without the block gets it, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0069();
      await run0069();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_CHARTER}` },
    ]);
  });

  it('gives Instagram the text of the draft once: its five lines replaced, an owner’s text kept after it; 0070 run again changes nothing (stage 10, part 32b)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0069_sales_charter_first');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const instagram = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.channel.instagram' ORDER BY version",
      );
    const [was, now] = INSTAGRAM_LOOK;
    const others = () =>
      query<{ key: string; version: number }>(
        url,
        "SELECT key, version FROM prompts WHERE active AND key <> 'system.channel.instagram' ORDER BY key",
      );
    const of0069 = (await instagram()).find((row) => row.active)!;
    expect(of0069).toEqual({
      version: 3,
      active: true,
      content: `${was}\n\n${INSTAGRAM_PHONE}`,
    });
    const othersBefore = await others();

    const upTo0070 = await migrationsUpTo('0070_instagram_look');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0070.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0070.remove();
    }

    // The five lines replaced by the draft, the block of the phone kept; no other text changes.
    const after = await instagram();
    expect(after.filter((row) => row.active)).toEqual([
      { version: 4, active: true, content: `${now}\n\n${INSTAGRAM_PHONE}` },
    ]);
    expect(await others()).toEqual(othersBefore);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0070_instagram_look.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0070 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0070();
      expect(await instagram()).toEqual(after);
      // An administrator's text: the draft before it, the text kept whole; once.
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.channel.instagram', 10, 'Свой текст Instagram.', true)",
      );
      await run0070();
      await run0070();
      // The five lines alone, nothing after them: the draft alone.
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.channel.instagram', 20, $1, true)",
        [was],
      );
      await run0070();
    } finally {
      await client.end();
    }
    expect((await instagram()).slice(-4)).toEqual([
      { version: 10, active: false, content: 'Свой текст Instagram.' },
      { version: 11, active: false, content: `${now}\n\nСвой текст Instagram.` },
      { version: 20, active: false, content: was },
      { version: 21, active: true, content: now },
    ]);
  });

  it('adds the block of the first message to the active sales once: 0071 run again changes nothing, an owner’s text gets it (stage 10, part 32c)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0070_instagram_look');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0070 = (await sales()).find((row) => row.active)!;
    expect(of0070.content).not.toContain('Первое сообщение со списком');

    const upTo0071 = await migrationsUpTo('0071_sales_first_list');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0071.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0071.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      {
        version: of0070.version + 1,
        active: true,
        content: `${of0070.content}\n\n${SALES_FIRST_LIST}`,
      },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0071_sales_first_list.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0071 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0071();
      expect(await sales()).toEqual(after);
      // An administrator's text without the block gets it, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0071();
      await run0071();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_FIRST_LIST}` },
    ]);
  });

  it('replaces the line of the airline asked in the active sales once, adds the tours of the calendar: 0072 run again changes nothing, an owner’s text gets the lines (stage 10, part 34b)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0071_sales_first_list');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const [was, now] = SALES_CHARTER_AIRLINE;
    const of0071 = (await sales()).find((row) => row.active)!;
    expect(of0071.content).toContain(was);

    const upTo0072 = await migrationsUpTo('0072_charter_airline');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0072.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0072.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      { version: of0071.version + 1, active: true, content: of0071.content.replace(was, now) },
    ]);
    expect(
      await query(
        url,
        "SELECT column_default, is_nullable FROM information_schema.columns WHERE table_name = 'destination_calendar' AND column_name = 'tours'",
      ),
    ).toEqual([{ column_default: "'[]'::jsonb", is_nullable: 'NO' }]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0072_charter_airline.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0072 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0072();
      expect(await sales()).toEqual(after);
      // An administrator's text without the line gets the new lines at its end under their title, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0072();
      await run0072();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      {
        version: 51,
        active: true,
        content: `Свои правила продаж.\n\n${SALES_CHARTER_AIRLINE_TITLE}\n${now}`,
      },
    ]);
  });

  it('adds the block of the new condition to the active sales once: 0073 run again changes nothing, an owner’s text gets it (stage 10, part 34c)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0072_charter_airline');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0072 = (await sales()).find((row) => row.active)!;
    expect(of0072.content).not.toContain('Новое условие клиента');

    const upTo0073 = await migrationsUpTo('0073_sales_new_condition');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0073.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0073.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      {
        version: of0072.version + 1,
        active: true,
        content: `${of0072.content}\n\n${SALES_NEW_CONDITION}`,
      },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0073_sales_new_condition.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0073 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0073();
      expect(await sales()).toEqual(after);
      // An administrator's text without the block gets it, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0073();
      await run0073();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NEW_CONDITION}` },
    ]);
  });

  it('takes the rating of the guests out of the active sales and adds its block once: 0074 run again changes nothing, an owner’s text gets the block (stage 10, part 35a)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0073_sales_new_condition');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0073 = (await sales()).find((row) => row.active)!;
    // The text the server has (the task of 26.11: «оценк» twice), with both lines.
    expect(of0073.content.match(/оценк/gu)).toHaveLength(2);
    for (const [was] of SALES_RATING_LINES) expect(of0073.content).toContain(was);

    const upTo0074 = await migrationsUpTo('0074_sales_no_rating');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0074.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0074.remove();
    }

    const without = SALES_RATING_LINES.reduce(
      (text, [was, now]) => text.replace(was, now),
      of0073.content,
    );
    expect(without).not.toMatch(/оценк|отзыв|рейтинг|Booking/iu);
    expect(without).toContain(
      'Важна цена - самая выгодная дата. Причину бери из данных варианта, не выдумывай.',
    );
    expect(without).toContain('11. Сомневается в отеле - покажи: фото, ссылка на отель.');
    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      { version: of0073.version + 1, active: true, content: `${without}\n\n${SALES_NO_RATING}` },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0074_sales_no_rating.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0074 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0074();
      expect(await sales()).toEqual(after);
      // An administrator's text without the lines and the block gets the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0074();
      await run0074();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NO_RATING}` },
    ]);
  });

  it('asks no name on «отлично», presses nobody who thinks and compares the cities, once: 0075 run again changes nothing, an owner’s text gets the block (stage 10, part 35b)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0074_sales_no_rating');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0074 = (await sales()).find((row) => row.active)!;
    // The text of the dialogue of 26.11: the name asked on any interest, «что смущает» asked.
    for (const [was] of SALES_AGREEMENT_LINES) expect(of0074.content).toContain(was);

    const upTo0075 = await migrationsUpTo('0075_sales_compare_departures');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0075.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0075.remove();
    }

    const changed = SALES_AGREEMENT_LINES.reduce(
      (text, [was, now]) => text.replace(was, now),
      of0074.content,
    );
    expect(changed).not.toMatch(/спроси одним вопросом, что смущает/iu);
    expect(changed).not.toContain('(спросить имя)');
    expect(changed).not.toContain('«Напишите имя и фамилию');
    // The rule of a customer ready to book stays: the name is asked then.
    expect(changed).toContain('15. Клиент готов бронировать - спроси, на чьё имя оформить заявку');
    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      { version: of0074.version + 1, active: true, content: `${changed}\n\n${SALES_COMPARE}` },
    ]);
    const sql = await readFile(
      join(MIGRATIONS_FOLDER, '0075_sales_compare_departures.sql'),
      'utf8',
    );
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0075 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0075();
      expect(await sales()).toEqual(after);
      // An administrator's text without the lines and the block gets the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0075();
      await run0075();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_COMPARE}` },
    ]);
  });

  it('hands over later, greets once, answers in the language of the last message, once: 0077 run again changes nothing, an owner’s text gets the blocks (stage 10, part 37a)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0076_message_deferral');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const versions = () =>
      query<{ key: string; version: number; active: boolean; content: string }>(
        url,
        "SELECT key, version, active, content FROM prompts WHERE key IN ('system.handoff', 'system.style') ORDER BY key, version",
      );
    const of0076 = await active();
    // The text of the dialogue of 26.11: a manager when no answer is anywhere.
    const handoffOf0076 = of0076.find((row) => row.key === 'system.handoff')!.content;
    for (const [was] of HANDOFF_LATER_LINES) expect(handoffOf0076).toContain(was);

    // 0077 alone: a migration after it may change other texts.
    const upTo0077 = await migrationsUpTo('0077_handoff_greeting_language');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0077.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0077.remove();
    }

    // The two keys, a version each; the others as they were.
    const expected = of0076.map((row) => {
      const next = (content: string) => ({ ...row, version: row.version + 1, content });
      switch (row.key) {
        case 'system.handoff':
          return next(
            `${HANDOFF_LATER_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${HANDOFF_LATER}`,
          );
        case 'system.style':
          return next(`${row.content}\n\n${STYLE_ONCE_MIXED}`);
        default:
          return row;
      }
    });
    expect(await active()).toEqual(expected);
    const handoff = expected.find((row) => row.key === 'system.handoff')!.content;
    expect(handoff).not.toMatch(/передавай, только если ответа/u);
    // The manner of the handoff of part 30 stays: after it the AI says nothing.
    expect(handoff).toContain(HANDOFF_SMOOTH);

    const sql = await readFile(
      join(MIGRATIONS_FOLDER, '0077_handoff_greeting_language.sql'),
      'utf8',
    );
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0077 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await versions();
      await run0077();
      expect(await versions()).toEqual(once);
      // An administrator's texts without the lines: each gets its block, once.
      await client.query(
        "UPDATE prompts SET active = false WHERE key IN ('system.handoff', 'system.style')",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.handoff', 10, 'Свои правила передачи.', true), ('system.style', 10, 'Свой стиль.', true)",
      );
      await run0077();
      await run0077();
    } finally {
      await client.end();
    }
    expect(
      (await active()).filter((row) => ['system.handoff', 'system.style'].includes(row.key)),
    ).toEqual([
      {
        key: 'system.handoff',
        version: 11,
        content: `Свои правила передачи.\n\n${HANDOFF_LATER}`,
      },
      { key: 'system.style', version: 11, content: `Свой стиль.\n\n${STYLE_ONCE_MIXED}` },
    ]);
  });

  it('makes the line of the language of the turn firm, once: 0078 run again changes nothing, an owner’s text without the line keeps its version (stage 10, part 38)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0077_handoff_greeting_language');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const styles = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.style' ORDER BY version",
      );
    const [was, now] = STYLE_LANGUAGE_LINE;
    const of0077 = await active();
    expect(of0077.find((row) => row.key === 'system.style')!.content).toContain(was);

    // 0078 alone: a migration after it may change other texts.
    const upTo0078 = await migrationsUpTo('0078_style_language_line');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0078.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0078.remove();
    }

    // The style, a version with the line replaced; the others as they were.
    expect(await active()).toEqual(
      of0077.map((row) =>
        row.key === 'system.style'
          ? { ...row, version: row.version + 1, content: row.content.replace(was, now) }
          : row,
      ),
    );
    const style = (await active()).find((row) => row.key === 'system.style')!.content;
    expect(style).toContain(now);
    expect(style).not.toContain('только подсказка');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0078_style_language_line.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0078 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await styles();
      await run0078();
      expect(await styles()).toEqual(once);
      // An administrator's text without the line: kept, no version.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.style'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 10, 'Свой стиль.', true)",
      );
      await run0078();
    } finally {
      await client.end();
    }
    expect((await styles()).filter((row) => row.active)).toEqual([
      { version: 10, active: true, content: 'Свой стиль.' },
    ]);
  });

  it('asks less, offers the lead later, advises the agency’s hotel, once: 0079 run again changes nothing, an owner’s text gets the block (stage 10, part 39)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0078_style_language_line');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0078 = await active();
    // The text of the dialogue of 30.11: a question at the end of every message.
    const salesOf0078 = of0078.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_MANNER_LINES) {
      expect([was, salesOf0078.includes(was)]).toEqual([was, true]);
    }

    // 0079 alone: a migration after it may change other texts.
    const upTo0079 = await migrationsUpTo('0079_sales_manner');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0079.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0079.remove();
    }

    // The sales, a version with the lines replaced and the block at the end; the others as they were.
    expect(await active()).toEqual(
      of0078.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_MANNER_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_MANNER}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(text).not.toContain('Заканчивай каждое сообщение');
    expect(text).not.toContain('предложи следующий шаг одним вопросом');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0079_sales_manner.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0079 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0079();
      expect(await sales()).toEqual(once);
      // An administrator's text without the lines: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0079();
      await run0079();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_MANNER}` },
    ]);
  });

  it('raises a time of a request stored below 90 s to 90, written to the history; 90 and more stays, run again nothing changes (stage 10, part 40)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0079_sales_manner');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    // The server's value (30.11): 30 s.
    await query(
      url,
      "INSERT INTO settings (key, value) VALUES ('search.supplierTimeoutSeconds', '30'::jsonb)",
    );
    const stored = () =>
      query<{ value: unknown }>(
        url,
        "SELECT value FROM settings WHERE key = 'search.supplierTimeoutSeconds'",
      );
    const history = () =>
      query<{ old_value: unknown; new_value: unknown; manager_id: string | null }>(
        url,
        "SELECT old_value, new_value, manager_id FROM settings_history WHERE key = 'search.supplierTimeoutSeconds' ORDER BY created_at",
      );

    const upTo0080 = await migrationsUpTo('0080_search_request_time');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0080.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0080.remove();
    }
    expect(await stored()).toEqual([{ value: 90 }]);
    expect(await history()).toEqual([{ old_value: 30, new_value: 90, manager_id: null }]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0080_search_request_time.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0080 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0080();
      await client.query(
        "UPDATE settings SET value = '120'::jsonb WHERE key = 'search.supplierTimeoutSeconds'",
      );
      await run0080();
    } finally {
      await client.end();
    }
    expect(await stored()).toEqual([{ value: 120 }]);
    expect(await history()).toHaveLength(1);
  });

  it('tells the total, the extras always, the optional ones asked, the dinner not known: 0081 run again changes nothing, an owner’s text gets the block (stage 10, part 41)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0080_search_request_time');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0080 = await active();
    const salesOf0080 = of0080.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_EXTRAS_LINES) {
      expect([was, salesOf0080.includes(was)]).toEqual([was, true]);
    }

    const upTo0081 = await migrationsUpTo('0081_sales_extras');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0081.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0081.remove();
    }

    expect(await active()).toEqual(
      of0080.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_EXTRAS_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_EXTRAS}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(text).not.toContain('предложи одну-две к месту');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0081_sales_extras.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0081 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0081();
      expect(await sales()).toEqual(once);
      // An administrator's text without the line: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0081();
      await run0081();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_EXTRAS}` },
    ]);
  });

  it('leaves a text the block would make longer than 20 000 characters as it is: the deploy never fails for it (stage 10, part 41)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0080_search_request_time');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
    await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
    await query(
      url,
      `INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, '${long}', true)`,
    );

    const upTo0081 = await migrationsUpTo('0081_sales_extras');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0081.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0081.remove();
    }

    expect(
      await query<{ version: number; content: string }>(
        url,
        "SELECT version, content FROM prompts WHERE key = 'system.sales' AND active",
      ),
    ).toEqual([{ version: 40, content: long }]);
  });

  it('asks the data before the first search in one message, the rooms of a big company, the photos only asked: 0082 run again changes nothing, an owner’s text gets the block (stage 10, part 42)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0081_sales_extras');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0081 = await active();
    const salesOf0081 = of0081.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_INPUTS_LINES) {
      expect([was, salesOf0081.includes(was)]).toEqual([was, true]);
    }

    const upTo0082 = await migrationsUpTo('0082_sales_inputs');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0082.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0082.remove();
    }

    expect(await active()).toEqual(
      of0081.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_INPUTS_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_INPUTS}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(text).not.toContain('не спрашивай о кровати ребёнку и номерах');
    // Every text of the migration really replaced one of the active text: the old one is gone,
    // the new one is there (a `replace` of a wrong character changes nothing, silently).
    for (const [was, now] of SALES_INPUTS_LINES) {
      expect([was, text.includes(was)]).toEqual([was, false]);
      expect([now, text.includes(now)]).toEqual([now, true]);
    }
    expect(text).not.toContain('необязательной строкой');
    expect(text).not.toContain('Фото ты отправлял сам');
    // The prompt stays within its 20 000 characters.
    expect(text.length).toBeLessThanOrEqual(20_000);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0082_sales_inputs.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0082 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0082();
      expect(await sales()).toEqual(once);
      // An administrator's text without the line: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0082();
      await run0082();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_INPUTS}` },
    ]);
  });

  it('brings the text of the first form of 0082 to the text of a fresh database by 0083; a fresh one and a second run stay (stage 10, part 42)', async () => {
    const fresh = await freshDatabase();
    // Up to 0083: the text 0083 brings the server's to (stage 10, part 47: 0089 comes after it).
    const upTo0083 = await migrationsUpTo('0083_sales_inputs_rest');
    try {
      await runMigrations(fresh, { migrationsFolder: upTo0083.folder });
    } finally {
      await upTo0083.remove();
    }
    const freshSales = () =>
      query<{ version: number; active: boolean; content: string }>(
        fresh,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const freshText = (await freshSales()).find((row) => row.active)!.content;

    // The server: 0081, the first form of 0082 (as it was applied), then the owner's edit.
    const url = await freshDatabase();
    const upTo0081 = await migrationsUpTo('0081_sales_extras');
    try {
      await runMigrations(url, { migrationsFolder: upTo0081.folder });
    } finally {
      await upTo0081.remove();
    }
    // 0082 as it was applied on the server (commit 11c2cbb7), kept as a file.
    const firstForm = await readFile(
      join(import.meta.dirname, 'support/sales-inputs-0082-first-form.sql'),
      'utf8',
    );
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      for (const statement of firstForm.split('--> statement-breakpoint')) {
        await client.query(statement);
      }
    } finally {
      await client.end();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const before = (await sales()).find((row) => row.active)!;
    for (const [was] of SALES_INPUTS_REST_LINES) {
      expect([was, before.content.includes(was)]).toEqual([was, true]);
    }

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0083_sales_inputs_rest.sql'), 'utf8');
    const run0083 = async (target: string) => {
      const one = new pg.Client({ connectionString: target });
      await one.connect();
      try {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await one.query(statement);
        }
      } finally {
        await one.end();
      }
    };
    await run0083(url);
    const after = await sales();
    const active = after.filter((row) => row.active);
    expect(active).toHaveLength(1);
    expect(active[0]!.version).toBe(before.version + 1);
    expect(active[0]!.content).toBe(freshText);
    expect(freshText.length).toBeLessThanOrEqual(20_000);
    for (const [was] of SALES_INPUTS_REST_LINES) expect(freshText.includes(was)).toBe(false);
    // The lines 0089 replaces are in the text of the server after 0083 (stage 10, part 47).
    for (const [was] of SALES_SEATS_LINES) expect(freshText.includes(was)).toBe(true);

    // A second run, and the fresh database: nothing new.
    await run0083(url);
    expect(await sales()).toEqual(after);
    const freshBefore = await freshSales();
    await run0083(fresh);
    expect(await freshSales()).toEqual(freshBefore);
  });

  it('tells the kind of the flight, the places of what they are of, the excursion and the dinner: 0089 over the active text, run again changes nothing, an owner’s text gets the block (stage 10, part 47)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0088_deal_reminders');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0088 = await active();
    const salesOf0088 = of0088.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_SEATS_LINES) {
      expect([was, salesOf0088.includes(was)]).toEqual([was, true]);
    }

    const upTo0089 = await migrationsUpTo('0089_sales_seats');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0089.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0089.remove();
    }

    expect(await active()).toEqual(
      of0088.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_SEATS_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_SEATS}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    // Every text of the migration really replaced one of the active text.
    for (const [was, now] of SALES_SEATS_LINES) {
      expect([was, text.includes(was)]).toEqual([was, false]);
      expect([now, text.includes(now)]).toEqual([now, true]);
    }
    expect(text).not.toContain('regular_flight');
    expect(text.length).toBeLessThanOrEqual(20_000);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0089_sales_seats.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0089 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0089();
      expect(await sales()).toEqual(once);
      // An administrator's text without the lines: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0089();
      await run0089();
      // A text the block would make longer than 20 000 characters stays as it is.
      const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [long],
      );
      await run0089();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 50, active: true, content: long },
      ]);
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.version === 41)).toEqual([
      { version: 41, active: false, content: `Свои правила продаж.\n\n${SALES_SEATS}` },
    ]);
  });

  it('says the rules of the sales once: 0092 over the active text, run again changes nothing, an owner’s text keeps its own lines (stage 10, part 49)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0091_ai_tool_traces');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0091 = await active();
    const salesOf0091 = of0091.find((row) => row.key === 'system.sales')!.content;
    // In characters, as `char_length` counts them (the 😊 of the greeting is one).
    expect([...salesOf0091].length).toBe(19_722);
    // Every text the migration replaces is once in the active text.
    for (const [was] of SALES_TRIM_LINES) {
      expect([was, salesOf0091.split(was).length - 1]).toEqual([was, 1]);
    }

    const upTo0092 = await migrationsUpTo('0092_sales_trim');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0092.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0092.remove();
    }

    const trimmed = SALES_TRIM_LINES.reduce(
      (text, [was, now]) => text.replace(was, () => now),
      salesOf0091,
    );
    expect(await active()).toEqual(
      of0091.map((row) =>
        row.key === 'system.sales' ? { ...row, version: row.version + 1, content: trimmed } : row,
      ),
    );
    expect([...trimmed].length).toBe(14_429);
    for (const [was] of SALES_TRIM_LINES)
      expect([was, trimmed.includes(was)]).toEqual([was, false]);
    // The blocks said elsewhere whole are gone; the others stay, a blank line between them.
    expect(trimmed).not.toContain('Рейтинг и отзывы (дополнение к правилам выше).');
    expect(trimmed).toContain('Цена с доплатами и новогодний ужин (дополнение к правилам выше).');
    expect(trimmed).not.toMatch(/\n\n\n/u);
    for (const heading of [
      'Как продавать.',
      'Чартер и регулярный рейс (дополнение к правилам выше).',
      'Согласие и раздумья (дополнение к правилам выше).',
      'Отказ, неудобства направления и фото (дополнение к правилам выше).',
      'Исходные данные и места детям (дополнение к правилам выше).',
      'Места, вид рейса, экскурсия и ужин (дополнение к правилам выше).',
    ]) {
      expect([heading, trimmed.includes(heading)]).toEqual([heading, true]);
    }

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0092_sales_trim.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0092 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0092();
      expect(await sales()).toEqual(once);
      // An administrator's text without the lines: it stays as it is, no new version.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0092();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 40, active: true, content: 'Свои правила продаж.' },
      ]);
      // An administrator's text with one of the lines among its own: that line goes, the rest stays.
      const [line] = SALES_TRIM_LINES.find(([, now]) => now === '')!;
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [`Свои правила продаж.${line}\n- Своя строка.`],
      );
      await run0092();
      await run0092();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 51, active: true, content: 'Свои правила продаж.\n- Своя строка.' },
      ]);
    } finally {
      await client.end();
    }
  });

  it('says the rules of the sales once over the text of the server (version 26, 2026-12-01, with the words an owner added to the first rule): no replacement half done, the owner’s words stay, run again changes nothing (stage 10, part 49)', async () => {
    const server = await readFile(
      join(import.meta.dirname, 'support/sales-server-v26.txt'),
      'utf8',
    );
    expect([...server].length).toBe(19_887);
    const ownerWords =
      'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить. Это тоже важная информация для подбора.';
    expect(server).toContain(ownerWords);
    const url = await freshDatabase();
    const before = await migrationsUpTo('0091_ai_tool_traces');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const writer = new pg.Client({ connectionString: url });
    await writer.connect();
    try {
      await writer.query("UPDATE prompts SET content = $1 WHERE key = 'system.sales' AND active", [
        server,
      ]);
    } finally {
      await writer.end();
    }
    const upTo0092 = await migrationsUpTo('0092_sales_trim');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0092.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0092.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const rows = await sales();
    const active = rows.filter((row) => row.active);
    expect(active).toHaveLength(1);
    const text = active[0]!.content;
    expect(text).toBe(
      SALES_TRIM_LINES.reduce((was, [from, to]) => was.replace(from, () => to), server),
    );
    expect([...text].length).toBe(14_594);
    expect([...text].length).toBeLessThan(20_000);
    // The owner's words stay, in the first rule, whole.
    expect(text).toContain(ownerWords);
    expect(text).toContain('1. Сначала пойми задачу. Нужны четыре вещи:');
    for (const [from, to] of SALES_TRIM_LINES) {
      // Nothing is left half done: a line that was is gone whole, the one that is now is there once.
      expect([from, text.includes(from)]).toEqual([from, false]);
      if (to !== '') expect([to, text.split(to).length - 1]).toEqual([to, 1]);
      // A line taken away leaves no piece of itself: its first words are not in the text.
      if (to === '') {
        const start = from.trim().slice(0, 40);
        expect([start, text.includes(start)]).toEqual([start, false]);
      }
    }
    expect(text).not.toMatch(/\n\n\n/u);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0092_sales_trim.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      for (const statement of sql.split('--> statement-breakpoint')) await client.query(statement);
      expect(await sales()).toEqual(rows);
    } finally {
      await client.end();
    }
  });

  it('tells the questions of a flight: 0093 over the active text, run again changes nothing, an owner’s text gets the block, the text of the server fits (stage 10, part 51)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0092_sales_trim');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0092 = await active();
    const salesOf0092 = of0092.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_FLIGHT_LINES) {
      expect([was, salesOf0092.split(was).length - 1]).toEqual([was, 1]);
    }

    const upTo0093 = await migrationsUpTo('0093_sales_flight_facts');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0093.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0093.remove();
    }

    const flightText = (text: string) =>
      `${SALES_FLIGHT_LINES.reduce((was, [from, to]) => was.replace(from, () => to), text)}\n\n${SALES_FLIGHT}`;
    expect(await active()).toEqual(
      of0092.map((row) =>
        row.key === 'system.sales'
          ? { ...row, version: row.version + 1, content: flightText(row.content) }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    // In characters, as `char_length` counts them.
    expect([...text].length).toBe(15_274);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0093_sales_flight_facts.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const run0093 = async () => {
      for (const statement of sql.split('--> statement-breakpoint')) {
        await client.query(statement);
      }
    };
    try {
      // Run again: nothing new.
      const once = await sales();
      await run0093();
      expect(await sales()).toEqual(once);
      // An administrator's text without the line: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0093();
      await run0093();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_FLIGHT}` },
      ]);
      // The text of the server (version 26 and 0092 — version 27, 14 594 characters): the line
      // found once, the owner's first rule as it is.
      const server = SALES_TRIM_LINES.reduce(
        (was, [from, to]) => was.replace(from, () => to),
        await readFile(join(import.meta.dirname, 'support/sales-server-v26.txt'), 'utf8'),
      );
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [server],
      );
      await run0093();
      const [onServer] = (await sales()).filter((row) => row.active);
      expect(onServer).toEqual({ version: 51, active: true, content: flightText(server) });
      expect([...onServer!.content].length).toBe(15_439);
      expect(onServer!.content).toContain(
        'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить.',
      );
    } finally {
      await client.end();
    }
  });

  it('tells of the facts of a hotel in the rules: 0095 adds its block to the active text once, run again changes nothing, an owner’s text gets it, a long one stays (stage 10, part 52)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0094_hotel_facts');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0094 = await active();

    const upTo0095 = await migrationsUpTo('0095_sales_hotel_facts');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0095.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0095.remove();
    }

    expect(await active()).toEqual(
      of0094.map((row) =>
        row.key === 'system.sales'
          ? { ...row, version: row.version + 1, content: `${row.content}\n\n${SALES_HOTEL_FACTS}` }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect([...text].length).toBe(15_274 + 2 + [...SALES_HOTEL_FACTS].length);
    // The owner, 2026-12-02: no offer of cheaper variants in the rules (0092 took the line away).
    expect(text).not.toContain('Есть варианты дешевле, показать?');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0095_sales_hotel_facts.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0095 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0095();
      expect(await sales()).toEqual(once);
      // An administrator's text: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0095();
      await run0095();
      expect((await sales()).filter((row) => row.version >= 40)).toEqual([
        { version: 40, active: false, content: 'Свои правила продаж.' },
        { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_HOTEL_FACTS}` },
      ]);
      // A text the block would make longer than 20 000 characters stays as it is.
      const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [long],
      );
      await run0095();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 50, active: true, content: long },
      ]);
    } finally {
      await client.end();
    }
  });

  it('tells of the facts of a hotel over the text of the server (version 26, then 0092 — version 27, 14 594 characters, 0093 — version 28): the owner’s words stay, within 20 000 (stage 10, part 52)', async () => {
    const server = await readFile(
      join(import.meta.dirname, 'support/sales-server-v26.txt'),
      'utf8',
    );
    const url = await freshDatabase();
    const before = await migrationsUpTo('0091_ai_tool_traces');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
    const writer = new pg.Client({ connectionString: url });
    await writer.connect();
    try {
      await writer.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 26, $1, true)",
        [server],
      );
    } finally {
      await writer.end();
    }
    const upTo0095 = await migrationsUpTo('0095_sales_hotel_facts');
    try {
      // 0092, 0093, 0094, 0095.
      expect(await runMigrations(url, { migrationsFolder: upTo0095.folder })).toEqual({
        applied: 4,
      });
    } finally {
      await upTo0095.remove();
    }
    const rows = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' AND version >= 26 ORDER BY version",
    );
    const trimmed = SALES_TRIM_LINES.reduce(
      (was, [from, to]) => was.replace(from, () => to),
      server,
    );
    expect([...trimmed].length).toBe(14_594);
    const flighted = `${SALES_FLIGHT_LINES.reduce((was, [from, to]) => was.replace(from, () => to), trimmed)}\n\n${SALES_FLIGHT}`;
    expect(rows).toEqual([
      { version: 26, active: false, content: server },
      { version: 27, active: false, content: trimmed },
      { version: 28, active: false, content: flighted },
      { version: 29, active: true, content: `${flighted}\n\n${SALES_HOTEL_FACTS}` },
    ]);
    const text = rows.at(-1)!.content;
    expect([...text].length).toBe(15_439 + 2 + [...SALES_HOTEL_FACTS].length);
    // The owner, 2026-12-02: no offer of cheaper variants in the rules (0092 took the line away).
    expect(text).not.toContain('Есть варианты дешевле, показать?');
    expect([...text].length).toBeLessThan(20_000);
    expect(text).toContain(
      'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить.',
    );
  });

  it('takes the offer of other dates out of the rules: 0096 changes one line of the active text, on a fresh database and on the text of the server, run again changes nothing (stage 10, part 52)', async () => {
    const server = await readFile(
      join(import.meta.dirname, 'support/sales-server-v26.txt'),
      'utf8',
    );
    const [[was, now]] = SALES_NO_OFFERS_LINES as [readonly [string, string]];
    const owner =
      'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить.';
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0096_sales_no_other_dates.sql'), 'utf8');
    const salesOf = (url: string) =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const run0096 = async (url: string) => {
      const client = new pg.Client({ connectionString: url });
      await client.connect();
      try {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      } finally {
        await client.end();
      }
    };
    for (const onServer of [false, true]) {
      const url = await freshDatabase();
      const before = await migrationsUpTo(
        onServer ? '0091_ai_tool_traces' : '0095_sales_hotel_facts',
      );
      try {
        await runMigrations(url, { migrationsFolder: before.folder });
      } finally {
        await before.remove();
      }
      if (onServer) {
        await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
        await query(
          url,
          `INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 26, '${server.replaceAll("'", "''")}', true)`,
        );
        const upTo0095 = await migrationsUpTo('0095_sales_hotel_facts');
        try {
          await runMigrations(url, { migrationsFolder: upTo0095.folder });
        } finally {
          await upTo0095.remove();
        }
      }
      const was95 = (await salesOf(url)).filter((row) => row.active);
      expect(was95).toHaveLength(1);
      const text95 = was95[0]!.content;
      // The line is found once, the owner's first rule is there.
      expect([onServer, text95.split(was).length - 1]).toEqual([onServer, 1]);
      if (onServer) expect(text95).toContain(owner);

      const upTo0096 = await migrationsUpTo('0096_sales_no_other_dates');
      try {
        expect(await runMigrations(url, { migrationsFolder: upTo0096.folder })).toEqual({
          applied: 1,
        });
      } finally {
        await upTo0096.remove();
      }

      const rows = (await salesOf(url)).filter((row) => row.version >= was95[0]!.version);
      expect(rows).toEqual([
        { version: was95[0]!.version, active: false, content: text95 },
        { version: was95[0]!.version + 1, active: true, content: text95.replace(was, () => now) },
      ]);
      const text = rows[1]!.content;
      expect(text).not.toContain('Есть и другие даты, подсказать?');
      if (onServer) expect(text).toContain(owner);
      expect([...text].length).toBe([...text95].length - [...was].length + [...now].length);
      expect([...text].length).toBeLessThan(20_000);
      // Run again: nothing new.
      await run0096(url);
      expect((await salesOf(url)).filter((row) => row.version >= was95[0]!.version)).toEqual(rows);
    }
  });

  it('names the term of the manager by reply_promise and asks the phone of Instagram always: 0105 and 0109 over the active texts, run again changes nothing (stage 10, part 55)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0096_sales_no_other_dates');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const promptsOf = (key: string) =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        `SELECT version, active, content FROM prompts WHERE key = '${key}' ORDER BY version`,
      );
    const cases = [
      ['system.handoff', HANDOFF_TERM_LINES, '0105_handoff_reply_promise'],
      ['system.channel.instagram', INSTAGRAM_PHONE_LINES, '0109_instagram_phone_always'],
    ] as const;
    const was = new Map<string, { version: number; content: string }>();
    for (const [key, lines] of cases) {
      const [active] = (await promptsOf(key)).filter((row) => row.active);
      // Every line is in the text of a fresh database, once.
      for (const [from] of lines)
        expect([key, active!.content.split(from).length - 1]).toEqual([key, 1]);
      was.set(key, active!);
    }
    const upTo0109 = await migrationsUpTo('0109_instagram_phone_always');
    try {
      // 0105 and 0109 with the migrations of the other parts between them (the build of stage 10:
      // 0100, 0106, 0107, 0108).
      expect(await runMigrations(url, { migrationsFolder: upTo0109.folder })).toEqual({
        applied: 6,
      });
    } finally {
      await upTo0109.remove();
    }
    const after = new Map<string, { version: number; active: boolean; content: string }[]>();
    for (const [key, lines] of cases) {
      const { version, content } = was.get(key)!;
      const rows = (await promptsOf(key)).filter((row) => row.version >= version);
      const now = lines.reduce((text, [from, to]) => text.replace(from, () => to), content);
      expect(rows).toEqual([
        { version, active: false, content },
        { version: version + 1, active: true, content: now },
      ]);
      after.set(key, rows);
    }
    // Run again: nothing new.
    for (const [key, , name] of cases) {
      const sql = await readFile(join(MIGRATIONS_FOLDER, `${name}.sql`), 'utf8');
      const client = new pg.Client({ connectionString: url });
      await client.connect();
      try {
        for (const statement of sql.split('--> statement-breakpoint'))
          await client.query(statement);
      } finally {
        await client.end();
      }
      expect((await promptsOf(key)).filter((row) => row.version >= was.get(key)!.version)).toEqual(
        after.get(key),
      );
    }
  });

  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0081_sales_extras');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
    await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
    await query(
      url,
      `INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, '${long}', true)`,
    );

    const upTo0082 = await migrationsUpTo('0082_sales_inputs');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0082.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0082.remove();
    }

    expect(
      await query<{ version: number; content: string }>(
        url,
        "SELECT version, content FROM prompts WHERE key = 'system.sales' AND active",
      ),
    ).toEqual([{ version: 40, content: long }]);
  });

  it('keeps the rules of the sales of the server short after every migration of the build of stage 10 (parts 54-61): the owner’s words of rule 1 stay, the block of part 60 is added once', async () => {
    const server = await readFile(
      join(import.meta.dirname, 'support/sales-server-v26.txt'),
      'utf8',
    );
    const owner =
      'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить. Это тоже важная информация для подбора.';
    const url = await freshDatabase();
    const before = await migrationsUpTo('0091_ai_tool_traces');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
    await query(
      url,
      `INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 26, '${server.replaceAll("'", "''")}', true)`,
    );
    const upTo0096 = await migrationsUpTo('0096_sales_no_other_dates');
    try {
      await runMigrations(url, { migrationsFolder: upTo0096.folder });
    } finally {
      await upTo0096.remove();
    }
    const [of0096] = await query<{ content: string }>(
      url,
      "SELECT content FROM prompts WHERE key = 'system.sales' AND active",
    );

    await runMigrations(url);

    const [text] = await query<{ content: string }>(
      url,
      "SELECT content FROM prompts WHERE key = 'system.sales' AND active",
    );
    // 0124 (stage 10, part 92): the line of the bed of a child said anew.
    const said = SALES_CHILD_PLACES_LINES.reduce(
      (content, [was, now]) => content.replace(was, now),
      of0096!.content,
    );
    expect(said).not.toBe(of0096!.content);
    // 0126 (part 95): rule 6 of a question of reference of a hotel or a tour; within 20 000.
    const [salesWas, salesNow] = DIALOGUE_FIXES_LINES.at(-1)!;
    expect(text!.content).toBe(
      `${said}\n\n${SALES_GDS_PRICE}\n\n${SALES_PHOTOS}\n\n${SALES_FACTS}\n\n${SALES_DIALOGUE}`.replace(
        salesWas,
        salesNow,
      ),
    );
    expect(text!.content).toContain(owner);
    expect([...text!.content].length).toBeLessThan(20_000);
  });
});
