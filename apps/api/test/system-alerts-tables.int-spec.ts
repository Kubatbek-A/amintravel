import { setTimeout as sleep } from 'node:timers/promises';
import { SYSTEM_ALERT_KINDS as CONTRACT_KINDS } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { SYSTEM_ALERT_KINDS } from '../src/db/schema.js';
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
 * The alerts of the platform in the tables (migration 0036, stage 6, part 2): one open alert of a
 * kind, the closed ones kept, a kind, a code and a number only, and the event of the live updates.
 * A database of its own, migrated: no row of these tests reaches another file.
 */
describe('the alerts of the platform in the tables', () => {
  const created: string[] = [];
  const events: string[] = [];
  let client: pg.Client;
  let listener: pg.Client;

  const insert = (kind: string, values: { status?: string; code?: string | null } = {}) =>
    client.query(
      `INSERT INTO system_alerts (kind, status, code, resolved_at) VALUES ($1, $2, $3, $4)`,
      [
        kind,
        values.status ?? 'open',
        values.code ?? null,
        values.status === 'resolved' ? new Date() : null,
      ],
    );

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    listener = new pg.Client({ connectionString: database.url });
    await listener.connect();
    listener.on('notification', (message) => events.push(message.payload ?? ''));
    await listener.query('LISTEN amin_changes');
  });

  beforeEach(async () => {
    await client.query('DELETE FROM system_alerts');
    await sleep(100);
    events.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('knows the same kinds as the contracts', () => {
    expect([...SYSTEM_ALERT_KINDS]).toEqual([...CONTRACT_KINDS]);
  });

  it('keeps one open alert of a kind, and as many closed ones as there were', async () => {
    await insert('disk_low');
    expect(await brokenConstraint(insert('disk_low'))).toBe('system_alerts_kind_open_key');
    await client.query(
      `UPDATE system_alerts SET status = 'resolved', resolved_at = now() WHERE kind = 'disk_low'`,
    );
    await insert('disk_low');
    await insert('disk_low', { status: 'resolved' });
    await insert('queue_stuck', { code: 'ai.reply' });

    const { rows } = await client.query<{ kind: string; status: string; count: number }>(
      `SELECT kind, status, count(*)::int AS count FROM system_alerts
       GROUP BY kind, status ORDER BY kind, status`,
    );
    expect(rows).toEqual([
      { kind: 'disk_low', status: 'open', count: 1 },
      { kind: 'disk_low', status: 'resolved', count: 2 },
      { kind: 'queue_stuck', status: 'open', count: 1 },
    ]);
  });

  it('refuses a kind nobody knows, a code of anything but the rules, and an end without its time', async () => {
    expect(await brokenConstraint(insert('banned'))).toBe('system_alerts_kind_check');
    expect(await brokenConstraint(insert('disk_low', { code: 'Айгуль' }))).toBe(
      'system_alerts_code_check',
    );
    expect(await brokenConstraint(insert('disk_low', { code: 'two words' }))).toBe(
      'system_alerts_code_check',
    );
    expect(
      await brokenConstraint(
        client.query(`INSERT INTO system_alerts (kind, status) VALUES ('disk_low', 'resolved')`),
      ),
    ).toBe('system_alerts_resolved_at_check');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO system_alerts (kind, status, resolved_at) VALUES ('disk_low', 'muted', now())`,
        ),
      ),
    ).toBe('system_alerts_status_check');
  });

  it('tells the panels when an alert opens, changes its code or closes — not when it is seen again', async () => {
    await insert('queue_stuck', { code: 'ai.reply' });
    await client.query(
      `UPDATE system_alerts SET last_seen_at = now(), value = 4 WHERE kind = 'queue_stuck'`,
    );
    await client.query(`UPDATE system_alerts SET code = 'message.send' WHERE kind = 'queue_stuck'`);
    await client.query(
      `UPDATE system_alerts SET status = 'resolved', resolved_at = now() WHERE kind = 'queue_stuck'`,
    );
    await sleep(200);

    expect(events.map((event) => JSON.parse(event) as unknown)).toEqual([
      { type: 'system.alerts' },
      { type: 'system.alerts' },
      { type: 'system.alerts' },
    ]);
  });
});
