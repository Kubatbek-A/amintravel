import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, databaseUrlFor, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/**
 * What migration 0037 (stage 6, part 3) prepares for the working number while the tables are small:
 * the indexes of the failed passes of the AI and of the age of the turns, a pass that outlives its
 * turn, and a database only its owner connects to. A database of its own, migrated: no row of these
 * tests reaches another file.
 */
describe('the tables before the working number', () => {
  const created: string[] = [];
  const probeRole = `amin_probe_${randomBytes(3).toString('hex')}`;
  const probePassword = randomBytes(12).toString('hex');
  let url: string;
  let client: pg.Client;

  /** A conversation with one turn `turnAgeDays` old and `passes` passes, the first `failed` failed. */
  const seed = async (passes: number, failed: number, turnAgeDays = 0) => {
    const customer = await client.query<{ id: string }>(
      'INSERT INTO customers DEFAULT VALUES RETURNING id',
    );
    const conversation = await client.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id`,
      [customer.rows[0]!.id],
    );
    const conversationId = conversation.rows[0]!.id;
    const turn = await client.query<{ id: string }>(
      `INSERT INTO ai_turns (conversation_id, status, lease_until, created_at, finished_at)
       VALUES ($1, 'done', now(), now() - make_interval(days => $2::int), now()) RETURNING id`,
      [conversationId, turnAgeDays],
    );
    const turnId = turn.rows[0]!.id;
    const runs = await client.query<{ id: string }>(
      `INSERT INTO ai_runs (turn_id, conversation_id, model, effort, status, error, finished_at)
       SELECT $1, $2, 'gpt-6-luna', 'low',
         CASE WHEN n <= $4::int THEN 'failed' ELSE 'replied' END,
         CASE WHEN n <= $4::int THEN 'model_unavailable' END, now()
       FROM generate_series(1, $3::int) AS n RETURNING id`,
      [turnId, conversationId, passes, failed],
    );
    return { turnId, runIds: runs.rows.map((row) => row.id) };
  };

  /** The plan of `statement` with sequential scans off: which index it can read. */
  const plan = async (statement: string): Promise<string> => {
    await client.query('SET enable_seqscan = off');
    try {
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`);
      return rows.map((row) => row['QUERY PLAN']).join('\n');
    } finally {
      await client.query('RESET enable_seqscan');
    }
  };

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
    const admin = new pg.Client({ connectionString: inject('adminUrl') });
    await admin.connect();
    try {
      await admin.query(`DROP ROLE IF EXISTS ${pg.escapeIdentifier(probeRole)}`);
    } finally {
      await admin.end();
    }
  });

  it('reads the failed passes of the AI by an index of their own', async () => {
    await seed(200, 3);
    await client.query('ANALYZE ai_runs');

    const { rows } = await client.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'ai_runs_failed_created_at_idx'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(created_at, id)');
    expect(rows[0]!.indexdef).toContain("WHERE (status = 'failed'::text)");
    // The «AI» tab of «Ошибки»: a page of the failed passes of 30 days, newest first.
    expect(
      await plan(`SELECT id FROM ai_runs WHERE status = 'failed'
        AND created_at > now() - interval '30 days' ORDER BY created_at DESC, id DESC LIMIT 51`),
    ).toContain('ai_runs_failed_created_at_idx');
    // The alert ai_failing: the failed passes of 15 minutes.
    expect(
      await plan(`SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '15 minutes'
        AND status = 'failed'
        AND coalesce(error, '') NOT IN ('model_quota_exceeded', 'model_unauthorized')`),
    ).toContain('ai_runs_failed_created_at_idx');
  });

  it('reads the old turns by their age', async () => {
    await seed(1, 0, 200);
    await client.query('ANALYZE ai_turns');

    expect(
      await plan(`SELECT id FROM ai_turns WHERE created_at < now() - interval '180 days'
        AND status <> 'running' ORDER BY created_at LIMIT 1000`),
    ).toContain('ai_turns_created_at_idx');
  });

  it('keeps the passes of a turn that goes, without their turn', async () => {
    const { turnId, runIds } = await seed(2, 1, 200);

    await client.query('DELETE FROM ai_turns WHERE id = $1', [turnId]);

    const { rows } = await client.query<{ id: string; turn_id: string | null }>(
      'SELECT id, turn_id FROM ai_runs WHERE id = ANY($1::uuid[]) ORDER BY id',
      [runIds],
    );
    expect(rows).toEqual(runIds.sort().map((id) => ({ id, turn_id: null })));
  });

  it('lets only the owner connect to the database of the platform, and any role to the others', async () => {
    const admin = new pg.Client({ connectionString: inject('adminUrl') });
    await admin.connect();
    try {
      await admin.query(
        `CREATE ROLE ${pg.escapeIdentifier(probeRole)} LOGIN PASSWORD '${probePassword}'`,
      );
    } finally {
      await admin.end();
    }
    const as = (target: string) => {
      const address = new URL(target);
      address.username = probeRole;
      address.password = probePassword;
      return new pg.Client({ connectionString: address.toString() });
    };

    const refused = as(url);
    const error = await refused.connect().then(
      () => undefined,
      (reason: unknown) => reason,
    );
    await refused.end().catch(() => undefined);
    expect(error).toBeInstanceOf(pg.DatabaseError);
    expect((error as pg.DatabaseError).code).toBe('42501');
    // WAHA's role makes its own databases from the maintenance one: that stays open to it.
    const other = as(databaseUrlFor(inject('adminUrl'), 'postgres'));
    await other.connect();
    await other.end();
    const publicConnect = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM pg_database d,
         aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
       WHERE d.datname = current_database() AND a.grantee = 0 AND a.privilege_type = 'CONNECT'`,
    );
    expect(publicConnect.rows).toEqual([{ count: 0 }]);
  });

  it('runs 0037 again over itself', async () => {
    const reopened = await reopenMigrationsFrom(client, '0037_ops_indexes');

    expect(reopened).toBeGreaterThanOrEqual(3);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    const indexes = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN ('ai_runs_failed_created_at_idx', 'ai_turns_created_at_idx')
       ORDER BY indexname`,
    );
    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'ai_runs_failed_created_at_idx',
      'ai_turns_created_at_idx',
    ]);
    const key = await client.query<{ confdeltype: string }>(
      "SELECT confdeltype FROM pg_constraint WHERE conname = 'ai_runs_turn_id_ai_turns_id_fk'",
    );
    expect(key.rows).toEqual([{ confdeltype: 'n' }]);
  });
});
