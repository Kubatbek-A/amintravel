import { appendFileSync, writeFileSync } from 'node:fs';
import { DealCountsQuerySchema, DealsQuerySchema } from '@amin/contracts';
import { sql, type SQL } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { dealCountsQuery, DealsReader, dealsPageQuery } from '../src/deals/deals-reader.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/** Where the plans and the times of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['DEALS_MEASURE'];
/** A sanity bound for the suite on a busy machine; the targets are checked alone. */
const SUITE_BOUND_MS = 2_000;
/** The targets of section 12 of the spec of the CRM, ms. No number there for the closed deals. */
const LIST_TARGET_MS = 50;
const SEARCH_TARGET_MS = 100;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * The reading of the deals on the volume of section 12: 20 000 deals, 5 000 of them open, 500 held by
 * the manager. `DEALS_MEASURE=<file>` writes the times and the plans there and holds the scenarios
 * that have a target to it.
 */
describe('the speed of reading the deals', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: DealsReader;
  let manager: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    reader = new DealsReader(db);
    const [row] = await db
      .insert(managers)
      .values({ email: 'speed@example.com', name: 'Speed', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    manager = row!.id;
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id
           FROM generate_series(1, 20000) i`,
      );
      await client.query(`
        INSERT INTO customers (id, name, phone, source)
          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'),
            CASE WHEN i % 3 = 0 THEN 'ad' END
          FROM seed
      `);
      await client.query(`
        INSERT INTO customer_tags (customer_id, tag)
          SELECT customer_id, 'vip' FROM seed WHERE i % 10 = 0
      `);
      await client.query(`
        INSERT INTO conversations
          (id, customer_id, channel, mode, created_at, last_message_at, last_customer_message_at)
        SELECT conversation_id, customer_id,
          CASE WHEN i % 4 = 0 THEN 'instagram' ELSE 'whatsapp' END, 'ai',
          now() - interval '90 days',
          now() - (i % 1000) * interval '1 hour',
          now() - (i % 900) * interval '1 hour'
        FROM seed
      `);
      await client.query(
        `INSERT INTO deals
           (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
            created_at, assigned_manager_id, destination, trip_from, trip_to, amount, currency,
            lost_reason, lost_from_stage, closed_at)
         SELECT deal_id, customer_id, conversation_id,
           CASE
             WHEN i <= 5000 THEN (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked','paid','in_trip'])[(i % 8) + 1]
             WHEN i % 2 = 0 THEN 'lost'
             ELSE 'returned'
           END,
           now() - (i % 700) * interval '1 hour',
           now() - (i % 800) * interval '1 hour',
           now() - interval '90 days',
           now() - (i % 2000) * interval '1 hour',
           CASE WHEN i <= 500 THEN $1::uuid END,
           CASE WHEN i % 5 = 0 THEN 'Кемер' ELSE 'Анталья' END,
           DATE '2027-01-01' + (i % 300),
           DATE '2027-01-08' + (i % 300),
           (i % 3000) + 100,
           'USD',
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'other' END,
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'lead' END,
           CASE WHEN i > 5000 THEN now() - (i % 2000) * interval '1 hour' END
         FROM seed`,
        [manager],
      );
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage)
          SELECT deal_id, now() - (i % 700) * interval '1 hour', 'created', 'auto', 'new_contact'
          FROM seed
      `);
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage)
          SELECT deal_id, now() - (i % 600) * interval '1 hour', 'stage', 'auto', 'discovery'
          FROM seed WHERE i <= 5000
      `);
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 120_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const page = (raw: Record<string, unknown>) => DealsQuerySchema.parse(raw);
  const counted = (raw: Record<string, unknown>) => DealCountsQuerySchema.parse(raw);
  /** A list: a target, or none for the closed deals, which section 12 gives no number for. */
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan: () => SQL;
  }[] = [
    {
      name: 'list, open, by the last move',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({}), manager),
      plan: () => dealsPageQuery(db, page({}), manager).getSQL(),
    },
    {
      name: 'list, mine',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ assignee: 'me' }), manager),
      plan: () => dealsPageQuery(db, page({ assignee: 'me' }), manager).getSQL(),
    },
    {
      name: "list, mine or nobody's",
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ assignee: 'mine_or_none' }), manager),
      plan: () => dealsPageQuery(db, page({ assignee: 'mine_or_none' }), manager).getSQL(),
    },
    {
      name: 'list, open, two stages',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ stages: ['lead', 'booked'] }), manager),
      plan: () => dealsPageQuery(db, page({ stages: ['lead', 'booked'] }), manager).getSQL(),
    },
    {
      name: 'list, open, silent over 3 days',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ minSilentDays: 3, sort: 'silent' }), manager),
      plan: () => dealsPageQuery(db, page({ minSilentDays: 3, sort: 'silent' }), manager).getSQL(),
    },
    {
      name: 'list, open, by the amount',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ sort: 'amount' }), manager),
      plan: () => dealsPageQuery(db, page({ sort: 'amount' }), manager).getSQL(),
    },
    {
      name: 'list, open, a tag',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ tag: 'vip' }), manager),
      plan: () => dealsPageQuery(db, page({ tag: 'vip' }), manager).getSQL(),
    },
    {
      name: 'counters, open',
      target: LIST_TARGET_MS,
      run: () => reader.counts(counted({}), manager),
      plan: () => dealCountsQuery(db, counted({}), manager).getSQL(),
    },
    {
      name: 'counters, mine',
      target: LIST_TARGET_MS,
      run: () => reader.counts(counted({ assignee: 'me' }), manager),
      plan: () => dealCountsQuery(db, counted({ assignee: 'me' }), manager).getSQL(),
    },
    {
      name: "counters, mine or nobody's",
      target: LIST_TARGET_MS,
      run: () => reader.counts(counted({ assignee: 'mine_or_none' }), manager),
      plan: () => dealCountsQuery(db, counted({ assignee: 'mine_or_none' }), manager).getSQL(),
    },
    {
      name: 'list, search by a name',
      target: SEARCH_TARGET_MS,
      run: () => reader.list(page({ q: 'Клиент 1234' }), manager),
      plan: () => dealsPageQuery(db, page({ q: 'Клиент 1234' }), manager).getSQL(),
    },
    {
      name: 'list, search by a number',
      target: SEARCH_TARGET_MS,
      run: () => reader.list(page({ q: '9965500123' }), manager),
      plan: () => dealsPageQuery(db, page({ q: '9965500123' }), manager).getSQL(),
    },
    {
      name: 'counters, search by a name',
      target: SEARCH_TARGET_MS,
      run: () => reader.counts(counted({ q: 'Клиент 1234' }), manager),
      plan: () => dealCountsQuery(db, counted({ q: 'Клиент 1234' }), manager).getSQL(),
    },
    {
      name: 'list, closed, by the last move',
      target: null,
      run: () => reader.list(page({ view: 'closed' }), manager),
      plan: () => dealsPageQuery(db, page({ view: 'closed' }), manager).getSQL(),
    },
    {
      name: 'list, all, by the last move',
      target: null,
      run: () => reader.list(page({ view: 'all' }), manager),
      plan: () => dealsPageQuery(db, page({ view: 'all' }), manager).getSQL(),
    },
    {
      name: 'counters, all',
      target: null,
      run: () => reader.counts(counted({ view: 'all' }), manager),
      plan: () => dealCountsQuery(db, counted({ view: 'all' }), manager).getSQL(),
    },
  ];

  it('reads the list and the counters quickly', async () => {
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
        const { rows } = await db.execute<{ 'QUERY PLAN': string }>(
          sql`EXPLAIN (ANALYZE, BUFFERS) ${scenario.plan()}`,
        );
        appendFileSync(
          MEASURE_FILE,
          `\n--- ${scenario.name}: ${median(times).toFixed(1)} ms (${times
            .map((time) => time.toFixed(1))
            .join(', ')})\n${rows.map((row) => row['QUERY PLAN']).join('\n')}\n`,
        );
      }
    }
    for (const { name, target, ms } of results) {
      if (MEASURE_FILE !== undefined && target !== null) {
        expect(ms, name).toBeLessThanOrEqual(target);
      } else {
        expect(ms, name).toBeLessThanOrEqual(SUITE_BOUND_MS);
      }
    }
  }, 120_000);
});
