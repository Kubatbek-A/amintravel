import { appendFileSync, writeFileSync } from 'node:fs';
import {
  FollowUpsQuerySchema,
  followUpToday,
  monthEnd,
  monthStart,
  shiftDay,
  TodayQuerySchema,
  weekStart,
} from '@amin/contracts';
import { sql, type SQL } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { TodayReader } from '../src/deals/today-reader.js';
import { DealStuckSource, dealStuckQuery } from '../src/deals/today-sources/deal-stuck.source.js';
import { followUpCasesQuery, ReminderSource } from '../src/deals/today-sources/reminder.source.js';
import { followUpRowsSql, FollowUpsReader } from '../src/follow-ups/follow-ups-reader.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the times of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['FOLLOW_UPS_MEASURE'];
/** A sanity bound for the suite on a busy machine; the target is checked alone. */
const SUITE_BOUND_MS = 2_000;
/** The target of a read of the calendar and of the queue, ms (section 12 of the spec of the CRM). */
const TARGET_MS = 100;
/**
 * The target of a read of the grid of a month at its most, 2 000 rows (stage 10, part 109): four
 * times the rows of a list; the SQL takes about half of it, the rest is the rows made into JSON.
 */
const GRID_TARGET_MS = 250;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * The calendar and the queue on a volume above the agency's (stage 10, part 107): 20 000 customers,
 * conversations and deals, 5 000 open, 60 000 messages, 30 000 follow-ups — 12 000 open over two
 * months around today, the rest done. `FOLLOW_UPS_MEASURE=<file>` writes the times and the plans.
 */
describe('the speed of the calendar of the follow-ups', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let queue: TodayReader;
  let calendar: FollowUpsReader;
  let manager: { id: string; role: 'manager' };
  const admin = { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10', role: 'admin' as const };

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 6 });
    db = createDb(pool);
    const settings = settingsStub({}) as unknown as SettingsService;
    queue = new TodayReader(db, [new ReminderSource(db), new DealStuckSource(db, settings)]);
    calendar = new FollowUpsReader(db);
    const [row] = await db
      .insert(managers)
      .values({ username: 'calendar', name: 'Calendar', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    manager = { id: row!.id, role: 'manager' };
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id
           FROM generate_series(1, 20000) i`,
      );
      await client.query(
        `INSERT INTO customers (id, name, phone, manager_id)
           SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'),
             CASE WHEN i % 7 = 0 THEN $1::uuid END
           FROM seed`,
        [manager.id],
      );
      await client.query(
        `INSERT INTO conversations
           (id, customer_id, channel, mode, created_at, last_message_at, last_customer_message_at)
         SELECT conversation_id, customer_id, CASE WHEN i % 5 = 0 THEN 'instagram' ELSE 'whatsapp' END,
           'ai', now() - interval '90 days', now() - (i % 1000) * interval '1 hour',
           now() - ((i % 1000) + 1) * interval '1 hour'
         FROM seed`,
      );
      await client.query(
        `INSERT INTO deals
           (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
            created_at, destination, lost_reason, lost_from_stage, closed_at)
         SELECT deal_id, customer_id, conversation_id,
           CASE
             WHEN i <= 5000 THEN (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked'])[(i % 6) + 1]
             ELSE 'lost'
           END,
           now() - (i % 700) * interval '1 hour', now() - (i % 800) * interval '1 hour',
           now() - interval '90 days', now() - (i % 2000) * interval '1 hour',
           (ARRAY['Турция', 'ОАЭ', 'Таиланд'])[(i % 3) + 1],
           CASE WHEN i > 5000 THEN 'other' END,
           CASE WHEN i > 5000 THEN 'lead' END,
           CASE WHEN i > 5000 THEN now() - (i % 2000) * interval '1 hour' END
         FROM seed`,
      );
      await client.query(`
        INSERT INTO messages (conversation_id, channel, direction, author, type, text, occurred_at, status)
          SELECT conversation_id, 'whatsapp', 'in', 'customer', 'text', 'x',
                 now() - (i % 900) * interval '1 hour', 'received'
          FROM seed, generate_series(1, 3)
      `);
      // 12 000 open over two months around today; 18 000 done.
      await client.query(`
        INSERT INTO follow_ups (customer_id, deal_id, due_on, reason, author, note, since_at,
            done_at, outcome)
          SELECT s.customer_id, CASE WHEN s.i <= 5000 THEN s.deal_id END,
            (now() at time zone 'Asia/Bishkek')::date + ((s.i + k) % 61) - 30,
            (ARRAY['thinking', 'will_write', 'silent', 'manager'])[((s.i + k) % 4) + 1],
            CASE WHEN (s.i + k) % 4 = 1 THEN 'bot' ELSE 'manager' END, 'x',
            now() - ((s.i + k) % 300) * interval '1 hour',
            CASE WHEN k > 0 THEN now() - ((s.i + k) % 900) * interval '1 hour' END,
            CASE WHEN k > 0 THEN 'done' END
          FROM seed s, generate_series(0, 2) k
          WHERE k = 0 AND s.i <= 12000 OR k > 0 AND s.i <= 9000
      `);
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 180_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const today = followUpToday();
  const query = (values: Record<string, string>) => FollowUpsQuerySchema.parse(values);
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan: () => SQL;
  }[] = [
    {
      name: 'the calendar, today, everybody',
      target: TARGET_MS,
      run: () => calendar.list(query({ scope: 'all', from: today, to: today }), admin),
      plan: () => followUpRowsSql(sql`f.done_at is null and f.due_on = ${today}::date`, 'due', 501),
    },
    {
      name: 'the calendar, a week, mine or nobody’s',
      target: TARGET_MS,
      run: () => calendar.list(query({ from: today, to: shiftDay(today, 6) }), manager),
      plan: () =>
        followUpRowsSql(
          sql`f.done_at is null and f.due_on between ${today}::date and ${shiftDay(today, 6)}::date`,
          'due',
          501,
        ),
    },
    {
      name: 'the calendar, a month, everybody, Turkey',
      target: TARGET_MS,
      run: () =>
        calendar.list(
          query({
            scope: 'all',
            from: shiftDay(today, -15),
            to: shiftDay(today, 15),
            destination: 'Турц',
          }),
          admin,
        ),
      plan: () => sql`select 1`,
    },
    {
      // Stage 10, part 109: the grid of a month reads its weeks whole, up to 2 000 rows.
      name: 'the calendar, the grid of a month, everybody, 2 000 rows',
      target: GRID_TARGET_MS,
      run: () =>
        calendar.list(
          query({
            scope: 'all',
            from: weekStart(monthStart(today)),
            to: shiftDay(weekStart(monthEnd(today)), 6),
            limit: '2000',
          }),
          admin,
        ),
      plan: () =>
        followUpRowsSql(
          sql`f.done_at is null and f.due_on between ${weekStart(monthStart(today))}::date
            and ${shiftDay(weekStart(monthEnd(today)), 6)}::date`,
          'due',
          2001,
        ),
    },
    {
      name: 'the calendar, the overdue, everybody',
      target: TARGET_MS,
      run: () => calendar.list(query({ scope: 'all', overdue: '1' }), admin),
      plan: () => sql`select 1`,
    },
    {
      name: 'the calendar, the done of a week',
      target: TARGET_MS,
      run: () =>
        calendar.list(
          query({ scope: 'all', status: 'done', from: shiftDay(today, -6), to: today }),
          admin,
        ),
      plan: () => sql`select 1`,
    },
    {
      name: 'the count of the menu, everybody',
      target: TARGET_MS,
      run: () => calendar.counts({ scope: 'all' }, admin),
      plan: () => sql`select 1`,
    },
    {
      name: 'the queue, everybody: follow-ups and stuck deals',
      target: TARGET_MS,
      run: () => queue.today(TodayQuerySchema.parse({ scope: 'all' }), admin.id),
      plan: () => followUpCasesQuery(db, { scope: 'all', managerId: admin.id }, 5_000).getSQL(),
    },
    {
      name: 'stuck deals held back by a follow-up, everybody',
      target: null,
      run: () =>
        dealStuckQuery(db, { scope: 'all', managerId: admin.id }, 5_000, { early: 5, late: 2 }),
      plan: () =>
        dealStuckQuery(db, { scope: 'all', managerId: admin.id }, 5_000, {
          early: 5,
          late: 2,
        }).getSQL(),
    },
  ];

  it('reads each within the bound', async () => {
    if (MEASURE_FILE !== undefined) writeFileSync(MEASURE_FILE, '');
    for (const scenario of SCENARIOS) {
      await scenario.run();
      const times: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const started = performance.now();
        await scenario.run();
        times.push(performance.now() - started);
      }
      const time = median(times);
      expect(time, scenario.name).toBeLessThan(SUITE_BOUND_MS);
      if (MEASURE_FILE !== undefined) {
        const plan = await db.execute(sql`explain analyze ${scenario.plan()}`);
        appendFileSync(
          MEASURE_FILE,
          `## ${scenario.name}: ${time.toFixed(1)} ms\n${plan.rows
            .map((row) => Object.values(row).join(''))
            .join('\n')}\n\n`,
        );
        if (scenario.target !== null) expect(time, scenario.name).toBeLessThan(scenario.target);
      }
    }
  }, 120_000);
});
