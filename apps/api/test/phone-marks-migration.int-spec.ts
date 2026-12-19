import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0131 (stage 10, part 104), in a database of its own that stands as before it: the mark
 * for a manager of a conversation a manager answered from the phone after it goes, as part 103
 * takes it away from the next answer from the phone on. A mark the phone did not answer stays: an
 * answer before the mark, a conversation of the AI, an answer from the panel, a message the
 * reconcile brought older than the change of the mode. A closed conversation answered after its
 * mark is cleared too: the code of part 103 does not look at the status. The mode, the status, the
 * times and the messages stay; run again, nothing changes.
 */

const HOUR_MS = 3_600_000;
const MARK = Date.parse('2026-12-10T09:00:00Z');
/** `hours` after the mark (before it when negative). */
const at = (hours: number) => new Date(MARK + hours * HOUR_MS);

interface Case {
  mode: 'ai' | 'human';
  status?: 'closed';
  attention: string;
  modeChangedAt: Date | null;
  /** The messages of a manager: from the phone (no manager), or from the panel. */
  answers: { at: Date; panel?: true }[];
}

const CASES = {
  // The phone's answer after the mark, the mode changed by it (its time).
  answered: {
    mode: 'human',
    attention: 'preexisting',
    modeChangedAt: at(1),
    answers: [{ at: at(1) }],
  },
  // Answered before the mark, the mark after it.
  before: {
    mode: 'human',
    attention: 'ai_failed',
    modeChangedAt: at(-1),
    answers: [{ at: at(-1) }],
  },
  // A conversation of the AI is never touched.
  ai: { mode: 'ai', attention: 'late_message', modeChangedAt: null, answers: [{ at: at(1) }] },
  // An answer from the panel took its mark away when it was sent: not the phone's.
  panel: {
    mode: 'human',
    attention: 'preexisting',
    modeChangedAt: null,
    answers: [{ at: at(1), panel: true }],
  },
  // The reconcile brought the phone's message after a manager took the conversation: older than
  // the mode, it changed nothing.
  older: { mode: 'human', attention: 'ai_failed', modeChangedAt: at(2), answers: [{ at: at(1) }] },
  // Closed after the answer: the code of part 103 took the mark away all the same.
  closed: {
    mode: 'human',
    status: 'closed',
    attention: 'channel_down',
    modeChangedAt: at(3),
    answers: [{ at: at(-2) }, { at: at(3) }],
  },
} satisfies Record<string, Case>;
type Name = keyof typeof CASES;

interface ConversationRow {
  id: string;
  mode: string;
  status: string;
  attention: string | null;
  attention_at: Date | null;
  mode_changed_at: Date | null;
  last_message_at: Date | null;
  updated_at: Date;
}

describe('migration 0131_phone_answered_marks', () => {
  let database: { name: string; url: string };
  let client: pg.Client;
  let listener: pg.Client;
  const announced: { type?: string; conversationId?: string; marker?: string }[] = [];
  const ids = {} as Record<Name, string>;

  async function conversations(): Promise<Record<Name, ConversationRow>> {
    const { rows } = await client.query<ConversationRow>(
      `SELECT id, mode, status, attention, attention_at, mode_changed_at, last_message_at, updated_at
         FROM conversations WHERE id = ANY($1::uuid[])`,
      [Object.values(ids)],
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    return Object.fromEntries(
      (Object.keys(ids) as Name[]).map((name) => [name, byId.get(ids[name])!]),
    ) as Record<Name, ConversationRow>;
  }

  async function messages(): Promise<Record<string, unknown>[]> {
    const { rows } = await client.query<Record<string, unknown>>(
      `SELECT id, conversation_id, author, manager_id, status, text, occurred_at, updated_at
         FROM messages WHERE conversation_id = ANY($1::uuid[]) ORDER BY id`,
      [Object.values(ids)],
    );
    return rows;
  }

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    const before = await migrationsUpTo('0130_excursion_posters_partner');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const { rows: managers } = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role)
       VALUES ('marks-104', 'Айпери', 'scrypt$placeholder', 'manager') RETURNING id`,
    );
    for (const [name, one] of Object.entries(CASES) as [Name, Case][]) {
      const { rows: customers } = await client.query<{ id: string }>(
        'INSERT INTO customers DEFAULT VALUES RETURNING id',
      );
      const { rows: made } = await client.query<{ id: string }>(
        `INSERT INTO conversations
           (customer_id, channel, mode, status, mode_changed_at, attention, attention_at, last_message_at)
         VALUES ($1, 'whatsapp', $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          customers[0]!.id,
          one.mode,
          one.status ?? 'open',
          one.modeChangedAt,
          one.attention,
          at(0),
          at(3),
        ],
      );
      ids[name] = made[0]!.id;
      for (const answer of one.answers) {
        await client.query(
          `INSERT INTO messages
             (conversation_id, channel, direction, author, manager_id, type, text, status, occurred_at)
           VALUES ($1, 'whatsapp', 'out', 'manager', $2, 'text', 'Здравствуйте!', 'sent', $3)`,
          [made[0]!.id, answer.panel === true ? managers[0]!.id : null, answer.at],
        );
      }
    }
    listener = new pg.Client({ connectionString: database.url });
    await listener.connect();
    listener.on('notification', (notification) => {
      announced.push(JSON.parse(notification.payload ?? '{}') as (typeof announced)[number]);
    });
    await listener.query('LISTEN amin_changes');
  });

  afterAll(async () => {
    await listener.end();
    await client.end();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('takes away the marks answered from the phone after them, and only their marks', async () => {
    const before = await conversations();
    const written = await messages();

    // 0131, 0132 of part 106, 0133 of part 107 and 0134 of part 110.
    expect(await runMigrations(database.url)).toEqual({ applied: 4 });

    const after = await conversations();
    for (const name of ['answered', 'closed'] as const) {
      expect(after[name]).toEqual({
        ...before[name],
        attention: null,
        attention_at: null,
        updated_at: expect.any(Date) as Date,
      });
    }
    for (const name of ['before', 'ai', 'panel', 'older'] as const) {
      expect(after[name]).toEqual(before[name]);
    }
    expect(after.closed.status).toBe('closed');
    expect(await messages()).toEqual(written);

    // The panels are told of the two conversations, as of any change of one.
    await client.query(`SELECT pg_notify('amin_changes', '{"marker":"done"}')`);
    await vi.waitFor(() => expect(announced).toContainEqual({ marker: 'done' }));
    expect(
      announced
        .filter((event) => event.type === 'conversation.updated')
        .map((event) => event.conversationId)
        .sort(),
    ).toEqual([ids.answered, ids.closed].sort());
  });

  it('changes nothing when run again', async () => {
    const before = await conversations();
    const written = await messages();

    expect(await reopenMigrationsFrom(client, '0131_phone_answered_marks')).toBe(4);
    // 0131, 0132 of part 106, 0133 of part 107 and 0134 of part 110.
    expect(await runMigrations(database.url)).toEqual({ applied: 4 });

    expect(await conversations()).toEqual(before);
    expect(await messages()).toEqual(written);
  });
});
