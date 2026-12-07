import pg from 'pg';
import { EVAL_RUN_STATUSES } from '@amin/contracts';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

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
 * What migration 0057 (stage 10, part 10) gives the check of the AI from the panel: the runs
 * (`ai_eval_runs`). A database of its own, migrated: no row of these tests reaches another file.
 */
describe('the table of the runs of the check', () => {
  const created: string[] = [];
  let client: pg.Client;
  let managerId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const manager = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role) VALUES ('eval-runs-e', 'E', 'x', 'admin') RETURNING id`,
    );
    managerId = manager.rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const insert = (status: string, budget: number, finished: boolean, error: string | null = null) =>
    client.query(
      `INSERT INTO ai_eval_runs (manager_id, status, budget_usd, error, finished_at) VALUES ($1, $2, $3, $4, $5) RETURNING id, scenario_ids, results, total, done, cost_usd`,
      [managerId, status, budget, error, finished ? new Date() : null],
    );

  it('keeps the states of a run, its ceiling up to ten dollars, and its end only once it is over', async () => {
    expect([...schema.EVAL_RUN_STATUSES]).toEqual([...EVAL_RUN_STATUSES]);
    const made = await insert('queued', 2, false);
    expect(made.rows[0]).toMatchObject({
      scenario_ids: [],
      results: [],
      total: 0,
      done: 0,
      cost_usd: '0.00000000',
    });
    expect(await brokenConstraint(insert('stopped', 0.0001, true))).toBeUndefined();
    expect(await brokenConstraint(insert('failed', 10, true, 'internal'))).toBeUndefined();
    expect(await brokenConstraint(insert('nope', 2, true))).toBe('ai_eval_runs_status_check');
    expect(await brokenConstraint(insert('done', 0, true))).toBe('ai_eval_runs_budget_check');
    expect(await brokenConstraint(insert('done', 10.5, true))).toBe('ai_eval_runs_budget_check');
    expect(await brokenConstraint(insert('done', 2, false))).toBe('ai_eval_runs_finished_at_check');
    expect(await brokenConstraint(insert('running', 2, true))).toBe(
      'ai_eval_runs_finished_at_check',
    );
    expect(await brokenConstraint(insert('failed', 2, true, ''))).toBe('ai_eval_runs_error_check');
  });

  it('keeps a run once its administrator is gone, without them', async () => {
    const other = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role) VALUES ('eval-runs-f', 'F', 'x', 'admin') RETURNING id`,
    );
    const run = await client.query<{ id: string }>(
      `INSERT INTO ai_eval_runs (manager_id, budget_usd) VALUES ($1, 2) RETURNING id`,
      [other.rows[0]!.id],
    );
    await client.query('DELETE FROM managers WHERE id = $1', [other.rows[0]!.id]);
    const left = await client.query('SELECT manager_id FROM ai_eval_runs WHERE id = $1', [
      run.rows[0]!.id,
    ]);
    expect(left.rows).toEqual([{ manager_id: null }]);
  });
});
