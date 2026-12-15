import { appendFileSync, writeFileSync } from 'node:fs';
import { analyticsRange } from '@amin/contracts';
import { type SQL, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { AnalyticsReader } from '../src/analytics/analytics-reader.js';
import { type Days, summarySql, teamSql } from '../src/analytics/analytics-sql.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { TodayReader } from '../src/deals/today-reader.js';
import { AiIdleSource } from '../src/deals/today-sources/ai-idle.source.js';
import { CustomerWaitingSource } from '../src/deals/today-sources/customer-waiting.source.js';
import { DealStuckSource } from '../src/deals/today-sources/deal-stuck.source.js';
import { FailedReplySource } from '../src/deals/today-sources/failed-reply.source.js';
import { HandedOverSource } from '../src/deals/today-sources/handed-over.source.js';
import { PaymentDueSource } from '../src/deals/today-sources/payment-due.source.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the times of a measurement go; unset — no measurement, a smaller set. */
const MEASURE_FILE = process.env['ANALYTICS_MEASURE'];
/** The messages of a conversation: 1 000 000 in all when measured. */
const MESSAGES = MEASURE_FILE === undefined ? 10 : 50;
/**
 * The target of the page (part 105: «за 1–2 с»), checked when measured: the week, the month, the
 * quarter. A year of chosen days reads every message of the set — measured, held to the suite's
 * bound only.
 */
const TARGET_MS = 2_000;
/** A sanity bound for the suite on a busy machine. */
const SUITE_BOUND_MS = 10_000;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const bishkekDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' });

/**
 * «Аналитика» on a year of work: 20 000 customers of WhatsApp and Instagram added over 365 days,
 * a deal each with its history, leads, searches of the last 30 days, the messages of every
 * conversation. `ANALYTICS_MEASURE=<file>` — 1 000 000 messages, the times and the plans there.
 */
describe('the speed of «Аналитика»', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: AnalyticsReader;
  let admin: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 6 });
    db = createDb(pool);
    const settings = settingsStub({}) as unknown as SettingsService;
    const today = new TodayReader(db, [
      new CustomerWaitingSource(db),
      new AiIdleSource(db, settings, new ContactPolicy(settings)),
      new FailedReplySource(db),
      new HandedOverSource(db),
      new DealStuckSource(db, settings),
      new PaymentDueSource(db, settings),
    ]);
    reader = new AnalyticsReader(pool, today);
    const rows = await db
      .insert(managers)
      .values(
        Array.from({ length: 6 }, (_, index) => ({
          username: `speed${index}`,
          name: `Менеджер ${index}`,
          passwordHash: 'x',
          role: index === 0 ? ('admin' as const) : ('manager' as const),
        })),
      )
      .returning({ id: managers.id });
    admin = rows[0]!.id;
    const holders = rows.map((row) => row.id);
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id,
             ($1::uuid[])[1 + i % 6] AS holder,
             now() - (i % 365) * interval '1 day' - (i % 24) * interval '1 hour' AS born
           FROM generate_series(1, 20000) i`,
        [holders],
      );
      await client.query(`
        INSERT INTO customers (id, name, phone, manager_id, created_at, erased_at)
          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'), holder, born,
            CASE WHEN i % 500 = 0 THEN now() END
          FROM seed`);
      await client.query(`
        INSERT INTO conversations
          (id, customer_id, channel, mode, status, mode_changed_at, created_at, last_message_at,
           last_customer_message_at)
        SELECT conversation_id, customer_id,
          CASE WHEN i % 10 < 7 THEN 'whatsapp' ELSE 'instagram' END,
          CASE WHEN i % 5 = 0 THEN 'human' ELSE 'ai' END,
          CASE WHEN i % 10 = 0 THEN 'closed' ELSE 'open' END,
          CASE WHEN i % 5 = 0 THEN born + interval '2 hours' END,
          born, born + interval '25 hours', born + interval '24 hours'
        FROM seed`);
      // The customer, then the bot or a manager; now and then a note of a hand-over.
      await client.query(
        `INSERT INTO messages
           (conversation_id, channel, direction, author, manager_id, type, text, occurred_at, status)
         SELECT conversation_id, CASE WHEN i % 10 < 7 THEN 'whatsapp' ELSE 'instagram' END,
           CASE WHEN k % 2 = 1 THEN 'in' ELSE 'out' END,
           CASE WHEN k % 2 = 1 THEN 'customer' WHEN k % 25 = 0 THEN 'system'
                WHEN i % 5 = 0 AND k > 6 THEN 'manager' ELSE 'ai' END,
           CASE WHEN k % 2 = 0 AND k % 25 <> 0 AND i % 5 = 0 AND k > 6 THEN holder END,
           'text',
           CASE WHEN k % 50 = 0 THEN 'AI передал диалог менеджеру: клиент просит менеджера.' ELSE 'x' END,
           born + k * interval '30 minutes',
           CASE WHEN k % 2 = 1 OR k % 25 = 0 THEN 'received' ELSE 'sent' END
         FROM seed, generate_series(1, $1::int) k`,
        [MESSAGES],
      );
      await client.query(`
        INSERT INTO deals
          (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
           created_at, destination, trip_from, amount, currency, lost_reason, lost_from_stage,
           closed_at)
        SELECT deal_id, customer_id, conversation_id,
          CASE WHEN i % 9 = 8 THEN 'lost'
            ELSE (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked','paid','returned'])[(i % 8) + 1] END,
          born + interval '1 day', born + interval '1 day', born, born,
          (ARRAY['Турция','Анталия','ОАЭ','Египет','Таиланд','Вьетнам','Кемер', NULL])[(i % 8) + 1],
          (born + interval '40 days')::date,
          CASE WHEN i % 8 >= 5 THEN 1000 + i % 900 END,
          CASE WHEN i % 8 >= 5 THEN (CASE WHEN i % 3 = 0 THEN 'EUR' ELSE 'USD' END) END,
          CASE WHEN i % 9 = 8 THEN (ARRAY['expensive','wrong_dates','competitor','silent','other','merged'])[(i % 6) + 1] END,
          CASE WHEN i % 9 = 8 THEN 'discovery' END,
          CASE WHEN i % 9 = 8 OR (i % 8) + 1 = 8 THEN born + interval '3 days' END
        FROM seed`);
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage, fact)
          SELECT deal_id, born, 'created', 'auto', 'new_contact', 'customer_message' FROM seed`);
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage)
          SELECT deal_id, born + s * interval '3 hours', 'stage', 'auto',
            (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked','paid','in_trip','returned'])[s + 1]
          FROM seed, generate_series(1, 7) s WHERE s <= i % 8`);
      await client.query(`
        INSERT INTO leads
          (conversation_id, customer_id, source, status, price_at_search, recheck_status,
           currency, customer_name, hotel_name, check_in, deal_id, created_at)
        SELECT conversation_id, customer_id,
          CASE WHEN i % 20 = 0 THEN 'excursion' ELSE 'manager' END,
          'new', 1000, 'unconfirmed', 'USD', 'x', 'Тур ' || i, (born + interval '30 days')::date,
          deal_id, born + interval '6 hours'
        FROM seed WHERE i % 5 = 0`);
      await client.query(`
        INSERT INTO searches
          (conversation_id, query, query_hash, partial, result_count, supplier_results,
           duration_ms, created_at)
        SELECT conversation_id,
          jsonb_build_object('departure', 'Бишкек',
            'country', (ARRAY['Турция','ОАЭ','Египет','Таиланд','Вьетнам'])[(k % 5) + 1],
            'resorts', '[]'::jsonb,
            'checkIn', jsonb_build_object('from', '2027-01-01', 'to', '2027-01-07'),
            'nights', jsonb_build_object('from', 7, 'to', 7), 'adults', 2,
            'childrenAges', '[]'::jsonb, 'meals', '[]'::jsonb, 'stars', '[]'::jsonb),
          md5(conversation_id::text || k), false, CASE WHEN k % 7 = 0 THEN 0 ELSE 50 END,
          '[]'::jsonb, 100, now() - (k % 30) * interval '1 day' - (i % 24) * interval '1 hour'
        FROM seed, generate_series(1, 2) k`);
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 300_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const today = bishkekDay.format(Date.now());
  const month = analyticsRange('month', today);
  const quarter = analyticsRange('quarter', today);
  const year = analyticsRange('custom', today, {
    from: bishkekDay.format(Date.now() - 365 * 86_400_000),
    to: today,
  });
  const days = (range: { from: string; to: string }): Days => ({ from: range.from, to: range.to });
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan?: SQL;
  }[] = [
    {
      name: 'the page, the month',
      target: TARGET_MS,
      run: () => reader.overview(month, admin),
      plan: teamSql(days(month)),
    },
    {
      name: 'the page, the quarter',
      target: TARGET_MS,
      run: () => reader.overview(quarter, admin),
      plan: teamSql(days(quarter)),
    },
    {
      name: 'the page, the year',
      target: null,
      run: () => reader.overview(year, admin),
      plan: summarySql(days(year)),
    },
    {
      name: 'the list of the payments, the quarter',
      target: TARGET_MS,
      run: () => reader.items({ ...days(quarter), metric: 'paid' }, admin),
    },
    {
      name: 'the list of the hand-overs, the month',
      target: TARGET_MS,
      run: () => reader.items({ ...days(month), metric: 'bot_handoffs' }, admin),
    },
  ];

  it('reads the page within the target', async () => {
    if (MEASURE_FILE !== undefined) writeFileSync(MEASURE_FILE, '');
    const results: { name: string; target: number | null; ms: number }[] = [];
    for (const scenario of SCENARIOS) {
      await scenario.run();
      const times: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const started = performance.now();
        await scenario.run();
        times.push(performance.now() - started);
      }
      results.push({ name: scenario.name, target: scenario.target, ms: median(times) });
      if (MEASURE_FILE !== undefined) {
        let plan = '';
        if (scenario.plan !== undefined) {
          const { rows } = await db.execute<{ 'QUERY PLAN': string }>(
            sql`EXPLAIN (ANALYZE, BUFFERS) ${scenario.plan}`,
          );
          plan = rows.map((row) => row['QUERY PLAN']).join('\n');
        }
        appendFileSync(
          MEASURE_FILE,
          `\n--- ${scenario.name}: ${median(times).toFixed(1)} ms (${times
            .map((time) => time.toFixed(1))
            .join(', ')})\n${plan}\n`,
        );
      }
    }
    for (const { name, target, ms } of results) {
      expect(ms, name).toBeLessThanOrEqual(
        MEASURE_FILE !== undefined && target !== null ? target : SUITE_BOUND_MS,
      );
    }
  }, 300_000);
});
