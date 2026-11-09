import { appendFileSync, writeFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { suppliers } from '../src/db/schema.js';
import {
  conversationsForNewDeal,
  DealSweep,
  DEAL_SWEEP_NEW_WINDOW_DAYS,
  leadsWithoutDeal,
  openDealsChanged,
} from '../src/deals/deal-sweep.service.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the time of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['DEAL_SWEEP_MEASURE'];
/** A sanity bound for the suite on a busy machine; the target of section 12 is checked alone. */
const SUITE_BOUND_MS = 2_000;
const TARGET_MS = 200;

/**
 * The run without changes, on the volume of section 12 of the spec of the CRM: 20 000 deals, 5 000
 * of them open, every one read within the lookback and nothing changed; 200 customers who wrote
 * within the quiet days of a closed deal; 300 leads of erased customers. `DEAL_SWEEP_MEASURE=<file>`
 * writes the plans there and holds the run to the target of 200 ms.
 */
describe('the speed of deal.sweep', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers);
    const [offerId] = await new LeadFixtures(db, 'speed-').offers(supplier!.id);
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TEMP TABLE seed AS
        SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id FROM generate_series(1, 20500) i;
        INSERT INTO customers (id, erased_at)
          SELECT customer_id, CASE WHEN i > 20200 THEN now() - interval '1 day' END FROM seed;
        INSERT INTO conversations
          (id, customer_id, channel, mode, created_at, updated_at, last_message_at, last_customer_message_at)
        SELECT conversation_id, customer_id, 'whatsapp', 'ai', now() - interval '60 days',
          now() - interval '1 day',
          CASE WHEN i BETWEEN 5001 AND 5200 THEN now() - interval '1 hour' ELSE now() - interval '8 days' END,
          CASE WHEN i BETWEEN 5001 AND 5200 THEN now() - interval '1 hour' ELSE now() - interval '8 days' END
        FROM seed;
        INSERT INTO deals
          (customer_id, conversation_id, stage, stage_changed_at, facts_since, synced_at, created_at,
           lost_reason, lost_from_stage, closed_at)
        SELECT customer_id, conversation_id,
          CASE WHEN i <= 5000 THEN 'lead' ELSE 'lost' END,
          now() - interval '2 days', now() - interval '60 days',
          CASE WHEN i <= 5000 THEN now() - interval '30 seconds' END,
          now() - interval '60 days',
          CASE WHEN i <= 5000 THEN NULL ELSE 'other' END,
          CASE WHEN i <= 5000 THEN NULL ELSE 'lead' END,
          CASE
            WHEN i <= 5000 THEN NULL
            WHEN i <= 5200 THEN now() - interval '2 days'
            ELSE now() - interval '20 days'
          END
        FROM seed WHERE i <= 20000;
      `);
      await client.query(
        `INSERT INTO leads
           (conversation_id, customer_id, offer_id, source, status, price_at_search, recheck_status,
            currency, customer_name)
         SELECT conversation_id, customer_id, $1, 'ai', 'new', 1, 'unconfirmed', 'USD', '—'
         FROM seed WHERE i > 20200`,
        [offerId],
      );
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 120_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  it('reads nothing and is quick when nothing changed', async () => {
    const sweep = new DealSweep(db, pool, settingsStub({}), logger);
    const started = performance.now();
    const outcome = await sweep.run();
    const ms = performance.now() - started;

    expect(outcome).toEqual({
      leads: 0,
      created: 0,
      read: 0,
      moved: 0,
      failed: 0,
      stopped: false,
    });

    if (MEASURE_FILE !== undefined) {
      writeFileSync(MEASURE_FILE, `DEAL_SWEEP_MS ${ms.toFixed(1)}\n`);
      const cutoff = new Date(Date.now() - DEAL_SWEEP_NEW_WINDOW_DAYS * 86_400_000);
      for (const [name, query] of [
        ['leads without a deal', leadsWithoutDeal(500)],
        ['conversations for a new deal', conversationsForNewDeal(cutoff, 7, 500)],
        ['open deals changed', openDealsChanged(500)],
      ] as const) {
        const { rows } = await db.execute<{ 'QUERY PLAN': string }>(
          sql`EXPLAIN (ANALYZE, BUFFERS) ${query}`,
        );
        appendFileSync(
          MEASURE_FILE,
          `\n--- ${name}\n${rows.map((row) => row['QUERY PLAN']).join('\n')}\n`,
        );
      }
      expect(ms).toBeLessThanOrEqual(TARGET_MS);
    } else {
      expect(ms).toBeLessThanOrEqual(SUITE_BOUND_MS);
    }
  }, 60_000);
});
