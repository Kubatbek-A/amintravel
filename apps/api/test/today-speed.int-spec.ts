import { appendFileSync, writeFileSync } from 'node:fs';
import { TodayQuerySchema } from '@amin/contracts';
import { sql, type SQL } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { TodayReader } from '../src/deals/today-reader.js';
import { AiIdleSource, aiIdleQuery } from '../src/deals/today-sources/ai-idle.source.js';
import {
  CustomerWaitingSource,
  customerWaitingQuery,
} from '../src/deals/today-sources/customer-waiting.source.js';
import { DealStuckSource, dealStuckQuery } from '../src/deals/today-sources/deal-stuck.source.js';
import { FailedReplySource } from '../src/deals/today-sources/failed-reply.source.js';
import {
  HandedOverSource,
  handedOverQuery,
} from '../src/deals/today-sources/handed-over.source.js';
import {
  PaymentDueSource,
  paymentDueQuery,
} from '../src/deals/today-sources/payment-due.source.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { DealSeed } from './support/deal-seed.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the times of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['TODAY_MEASURE'];
/** A sanity bound for the suite on a busy machine; the target is checked alone. */
const SUITE_BOUND_MS = 2_000;
/** The target of section 12 of the spec of the CRM, ms. */
const TARGET_MS = 100;
const RUNS = 3;
/** A number nobody in the set has but one customer. */
const LISTED_NUMBER = '996550000001';

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * The queue on the volume of section 12: 20 000 deals and conversations, 5 000 open deals, messages
 * and leads. `TODAY_MEASURE=<file>` writes the times and the plans there and holds the target.
 */
describe('the speed of the queue «Сегодня»', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: TodayReader;
  /** The AI on, a list of one number: every contact is off it. */
  let listReader: TodayReader;
  let manager: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 6 });
    db = createDb(pool);
    const readerOf = (values: Parameters<typeof settingsStub>[0]) => {
      const settings = settingsStub(values) as unknown as SettingsService;
      return new TodayReader(db, [
        new CustomerWaitingSource(db),
        new AiIdleSource(db, settings, new ContactPolicy(settings)),
        new FailedReplySource(db),
        new HandedOverSource(db),
        new DealStuckSource(db, settings),
        new PaymentDueSource(db, settings),
      ]);
    };
    reader = readerOf({});
    listReader = readerOf({ 'ai.enabled': true, 'whatsapp.allowedNumbers': [LISTED_NUMBER] });
    const [row] = await db
      .insert(managers)
      .values({ email: 'today@example.com', name: 'Today', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    manager = row!.id;
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id
           FROM generate_series(1, 20000) i`,
      );
      // The holders of the customers (stage 10, part 57): as the deals and the conversations had.
      await client.query(
        `
        INSERT INTO customers (id, name, phone, manager_id)
          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'),
            CASE WHEN i <= 500 OR i % 7 = 0 THEN $1::uuid END
          FROM seed
      `,
        [manager],
      );
      await client.query(`
        INSERT INTO customer_identities (customer_id, channel, kind, external_id)
          SELECT customer_id, 'whatsapp', 'phone', '99655' || lpad(i::text, 7, '0') FROM seed
      `);
      await client.query(
        `INSERT INTO conversations
           (id, customer_id, channel, mode, status, mode_changed_at, assigned_manager_id,
            attention, attention_at, created_at, last_message_at, last_customer_message_at)
         SELECT conversation_id, customer_id, 'whatsapp',
           CASE WHEN i <= 4000 THEN 'human' ELSE 'ai' END,
           CASE WHEN i % 10 = 0 THEN 'closed' ELSE 'open' END,
           CASE WHEN i <= 4000 THEN now() - (i % 500) * interval '1 hour' END,
           CASE WHEN i % 7 = 0 THEN $1::uuid END,
           CASE WHEN i % 97 = 0 THEN 'ai_failed' END,
           CASE WHEN i % 97 = 0 THEN now() - (i % 200) * interval '1 hour' END,
           now() - interval '90 days',
           now() - (i % 1000) * interval '1 hour',
           CASE WHEN i % 3 = 0 THEN now() - (i % 1000) * interval '1 hour'
                ELSE now() - ((i % 1000) + 1) * interval '1 hour' END
         FROM seed`,
        [manager],
      );
      await client.query(
        `INSERT INTO deals
           (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
            created_at, assigned_manager_id, payment_due_on, lost_reason, lost_from_stage, closed_at)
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
           CASE WHEN i <= 5000 AND i % 16 = 5 THEN CURRENT_DATE + (i % 5) END,
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'other' END,
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'lead' END,
           CASE WHEN i > 5000 THEN now() - (i % 2000) * interval '1 hour' END
         FROM seed`,
        [manager],
      );
      await client.query(`
        INSERT INTO messages (conversation_id, channel, direction, author, type, text, occurred_at, status)
          SELECT conversation_id, 'whatsapp', 'in', 'customer', 'text', 'x',
                 now() - (i % 900) * interval '1 hour', 'received'
          FROM seed, generate_series(1, 3)
      `);
      await client.query(`
        INSERT INTO messages (conversation_id, channel, direction, author, type, text, occurred_at, status)
          SELECT conversation_id, 'whatsapp', 'out', 'manager', 'text', 'x',
                 now() - (i % 400) * interval '1 hour', 'sent'
          FROM seed WHERE i <= 2000
      `);
      const seed = new DealSeed(client);
      const offerId = await seed.offer();
      await client.query(
        `INSERT INTO leads
           (conversation_id, customer_id, offer_id, source, status, price_at_search,
            price_at_recheck, recheck_status, currency, customer_name, deal_id)
         SELECT conversation_id, customer_id, $1::uuid, 'ai',
           CASE WHEN i % 16 = 13 THEN 'paid' ELSE 'booked' END,
           900, 1000, 'same', 'USD', 'x', deal_id
         FROM seed WHERE i <= 5000 AND i % 8 = 5`,
        [offerId],
      );
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 180_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const query = (scope: 'mine_or_none' | 'all') => TodayQuerySchema.parse({ scope });
  const audience = (scope: 'mine_or_none' | 'all') => ({ scope, managerId: manager });
  const LIMIT = 5_000;
  const IDLE_OFF = {
    enabled: false,
    rules: {
      whatsapp: { kind: 'list', numbers: [] },
      instagram: { kind: 'usernames', usernames: [] },
    },
  } as const;
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan: () => SQL;
  }[] = [
    {
      name: "the queue, mine or nobody's",
      target: TARGET_MS,
      run: () => reader.today(query('mine_or_none'), manager),
      plan: () => customerWaitingQuery(db, audience('mine_or_none'), LIMIT).getSQL(),
    },
    {
      name: 'the queue, everybody',
      target: TARGET_MS,
      run: () => reader.today(query('all'), manager),
      plan: () => customerWaitingQuery(db, audience('all'), LIMIT).getSQL(),
    },
    {
      name: 'the queue, everybody, the AI on and a list',
      target: TARGET_MS,
      run: () => listReader.today(query('all'), manager),
      plan: () =>
        aiIdleQuery(db, audience('all'), LIMIT, {
          enabled: true,
          rules: {
            whatsapp: { kind: 'list', numbers: [LISTED_NUMBER] },
            instagram: { kind: 'usernames', usernames: [] },
          },
        }).getSQL(),
    },
    {
      name: 'the AI idle, everybody',
      target: null,
      run: () => aiIdleQuery(db, audience('all'), LIMIT, IDLE_OFF),
      plan: () => aiIdleQuery(db, audience('all'), LIMIT, IDLE_OFF).getSQL(),
    },
    {
      name: 'handed over, everybody',
      target: null,
      run: () => handedOverQuery(db, audience('all'), LIMIT),
      plan: () => handedOverQuery(db, audience('all'), LIMIT).getSQL(),
    },
    {
      name: 'stuck deals, everybody',
      target: null,
      run: () => dealStuckQuery(db, audience('all'), LIMIT, { early: 5, late: 2 }),
      plan: () => dealStuckQuery(db, audience('all'), LIMIT, { early: 5, late: 2 }).getSQL(),
    },
    {
      name: 'payments, everybody',
      target: null,
      run: () => paymentDueQuery(db, audience('all'), LIMIT, 2),
      plan: () => paymentDueQuery(db, audience('all'), LIMIT, 2).getSQL(),
    },
  ];

  it('reads the queue quickly', async () => {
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
