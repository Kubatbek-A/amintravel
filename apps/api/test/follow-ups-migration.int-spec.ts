import {
  FOLLOW_UP_ACTORS as CONTRACT_ACTORS,
  FOLLOW_UP_AUTHORS as CONTRACT_AUTHORS,
  FOLLOW_UP_EVENT_KINDS as CONTRACT_EVENT_KINDS,
  FOLLOW_UP_NOTE_MAX as CONTRACT_NOTE_MAX,
  FOLLOW_UP_OUTCOMES as CONTRACT_OUTCOMES,
  FOLLOW_UP_REASONS as CONTRACT_REASONS,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import {
  FOLLOW_UP_ACTORS,
  FOLLOW_UP_AUTHORS,
  FOLLOW_UP_EVENT_KINDS,
  FOLLOW_UP_NOTE_MAX,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_REASONS,
} from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0133 (stage 10, part 107), in a database of its own that stands as before it: the
 * follow-ups of the customers and their history; the reminders of the deals of part 46 come over
 * as a manager's follow-ups — the open deal's open, the closed deal's done by the close; the
 * columns of the deals stay as they were. Run again, nothing changes.
 */

const CHECK_VIOLATION = '23514';

describe('migration 0133_follow_ups', () => {
  let database: { name: string; url: string };
  let client: pg.Client;
  let customerId: string;
  let openDeal: string;
  let lostDeal: string;

  async function refusal(text: string, values: unknown[]): Promise<string | null> {
    try {
      await client.query('SAVEPOINT probe');
      await client.query(text, values);
      await client.query('RELEASE SAVEPOINT probe');
      return null;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT probe');
      return (error as { code?: string }).code ?? 'unknown';
    }
  }

  const followUps = async () =>
    (
      await client.query<Record<string, unknown>>(
        `SELECT deal_id, due_on::text AS due_on, due_time, reason, approx, note, author, created_by,
           assignee_id, outcome, done_at IS NOT NULL AS done, done_by
         FROM follow_ups ORDER BY due_on, id`,
      )
    ).rows;

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    const before = await migrationsUpTo('0132_not_customer');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const { rows: customers } = await client.query<{ id: string }>(
      "INSERT INTO customers (name) VALUES ('Айгуль') RETURNING id",
    );
    customerId = customers[0]!.id;
    const { rows: other } = await client.query<{ id: string }>(
      "INSERT INTO customers (name) VALUES ('Бакыт') RETURNING id",
    );
    // A reminder of an open deal, of a lost one, and a deal without one.
    const { rows: open } = await client.query<{ id: string }>(
      `INSERT INTO deals (customer_id, stage, facts_since, reminder_on, reminder_text)
       VALUES ($1, 'discovery', now(), '2026-12-20', 'Перезвонить после обеда') RETURNING id`,
      [customerId],
    );
    openDeal = open[0]!.id;
    const { rows: lost } = await client.query<{ id: string }>(
      `INSERT INTO deals (customer_id, stage, facts_since, reminder_on, reminder_text,
         lost_reason, lost_from_stage, closed_at)
       VALUES ($1, 'lost', now(), '2026-11-01', 'Напомнить об оплате', 'silent', 'lead',
         '2026-11-05T10:00:00Z') RETURNING id`,
      [other[0]!.id],
    );
    lostDeal = lost[0]!.id;
    await client.query(
      `INSERT INTO deals (customer_id, stage, facts_since, lost_reason, lost_from_stage, closed_at)
       VALUES ($1, 'lost', now(), 'other', 'discovery', now())`,
      [customerId],
    );
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('keeps the lists of the schema and of the contracts the same', () => {
    expect([...FOLLOW_UP_REASONS]).toEqual([...CONTRACT_REASONS]);
    expect([...FOLLOW_UP_AUTHORS]).toEqual([...CONTRACT_AUTHORS]);
    expect([...FOLLOW_UP_OUTCOMES]).toEqual([...CONTRACT_OUTCOMES]);
    expect([...FOLLOW_UP_EVENT_KINDS]).toEqual([...CONTRACT_EVENT_KINDS]);
    expect([...FOLLOW_UP_ACTORS]).toEqual([...CONTRACT_ACTORS]);
    expect(FOLLOW_UP_NOTE_MAX).toBe(CONTRACT_NOTE_MAX);
  });

  it('brings the reminders of the deals over as a manager’s follow-ups; the deals stay', async () => {
    expect(await runMigrations(database.url)).toEqual({ applied: 2 });

    expect(await followUps()).toEqual([
      {
        deal_id: lostDeal,
        due_on: '2026-11-01',
        due_time: null,
        reason: 'manager',
        approx: false,
        note: 'Напомнить об оплате',
        author: 'manager',
        created_by: null,
        assignee_id: null,
        outcome: 'deal_closed',
        done: true,
        done_by: null,
      },
      {
        deal_id: openDeal,
        due_on: '2026-12-20',
        due_time: null,
        reason: 'manager',
        approx: false,
        note: 'Перезвонить после обеда',
        author: 'manager',
        created_by: null,
        assignee_id: null,
        outcome: null,
        done: false,
        done_by: null,
      },
    ]);
    const { rows: done } = await client.query<{ at: string }>(
      `SELECT done_at::text AS at FROM follow_ups WHERE deal_id = $1`,
      [lostDeal],
    );
    expect(new Date(done[0]!.at).toISOString()).toBe('2026-11-05T10:00:00.000Z');
    const { rows: events } = await client.query(
      `SELECT e.kind, e.actor, e.manager_id, e.reason, e.due_on::text AS due_on, e.outcome,
         f.deal_id
       FROM follow_up_events e JOIN follow_ups f ON f.id = e.follow_up_id
       ORDER BY f.due_on, e.kind COLLATE "C"`,
    );
    expect(events).toEqual([
      {
        kind: 'created',
        actor: 'system',
        manager_id: null,
        reason: 'manager',
        due_on: '2026-11-01',
        outcome: null,
        deal_id: lostDeal,
      },
      {
        kind: 'done',
        actor: 'system',
        manager_id: null,
        reason: 'manager',
        due_on: '2026-11-01',
        outcome: 'deal_closed',
        deal_id: lostDeal,
      },
      {
        kind: 'created',
        actor: 'system',
        manager_id: null,
        reason: 'manager',
        due_on: '2026-12-20',
        outcome: null,
        deal_id: openDeal,
      },
    ]);
    const { rows: deals } = await client.query(
      'SELECT reminder_on::text AS reminder_on, reminder_text FROM deals WHERE id = $1',
      [openDeal],
    );
    expect(deals).toEqual([
      { reminder_on: '2026-12-20', reminder_text: 'Перезвонить после обеда' },
    ]);
  });

  it('refuses a reason, an author, an outcome, words and a time of the day outside the rules', async () => {
    await client.query('BEGIN');
    try {
      const insert = `INSERT INTO follow_ups (customer_id, due_on, reason, author, note, due_time,
          done_at, outcome) VALUES ($1, '2026-12-20', $2, $3, $4, $5, $6, $7)`;
      const good = [customerId, 'thinking', 'bot', null, null, null, null];
      expect(await refusal(insert, good)).toBeNull();
      expect(await refusal(insert, [customerId, 'later', 'bot', null, null, null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(await refusal(insert, [customerId, 'thinking', 'ai', null, null, null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(await refusal(insert, [customerId, 'thinking', 'bot', '', null, null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', 'я'.repeat(301), null, null, null]),
      ).toBe(CHECK_VIOLATION);
      expect(await refusal(insert, [customerId, 'thinking', 'bot', null, '9:00', null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, '09:00', null, null]),
      ).toBeNull();
      // Done goes with its outcome.
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, null, new Date(), null]),
      ).toBe(CHECK_VIOLATION);
      expect(await refusal(insert, [customerId, 'thinking', 'bot', null, null, null, 'done'])).toBe(
        CHECK_VIOLATION,
      );
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, null, new Date(), 'later']),
      ).toBe(CHECK_VIOLATION);
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, null, new Date(), 'wrote']),
      ).toBeNull();
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('tells the panels of a change of a follow-up, by its customer', async () => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT tgname AS name FROM pg_trigger WHERE tgrelid = 'follow_ups'::regclass
         AND NOT tgisinternal ORDER BY tgname COLLATE "C"`,
    );
    expect(rows.map((row) => row.name)).toEqual([
      'follow_ups_notify_change',
      'follow_ups_set_updated_at',
    ]);
  });

  it('changes nothing when run again', async () => {
    const before = await followUps();

    expect(await reopenMigrationsFrom(client, '0133_follow_ups')).toBe(2);
    expect(await runMigrations(database.url)).toEqual({ applied: 2 });

    expect(await followUps()).toEqual(before);
    const { rows } = await client.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM follow_up_events',
    );
    expect(rows[0]!.n).toBe(3);
  });
});
