import { randomBytes, randomUUID } from 'node:crypto';
import {
  LEAD_SOURCES as API_LEAD_SOURCES,
  LEAD_STATUSES as API_LEAD_STATUSES,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  leadEvents,
  leads,
  messages,
  type NewMessage,
  suppliers,
} from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');

/** The constraint a statement broke, and how. */
async function violation(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    const pgError = findPgError(error);
    return { code: pgError?.code, constraint: pgError?.constraint };
  }
  throw new Error('the database accepted the statement');
}

/** Migration 0024 (stage 4, part 3): the notes of the system, the notifications of the leads. */
describe('the notes of the system and the notifications of the leads', () => {
  let pool: pg.Pool;
  let db: Db;
  let listener: pg.Client;
  let kompasId: string;
  let fixtures: LeadFixtures;
  const received: Record<string, unknown>[] = [];

  /** What was announced of the lead so far, in order; a marker sent after it comes after it. */
  const announcedOf = async (leadId: string): Promise<Record<string, unknown>[]> => {
    const marker = randomUUID();
    await pool.query('SELECT pg_notify($1, $2)', [CHANGES_CHANNEL, JSON.stringify({ marker })]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    const all = received.splice(0);
    return all.filter((entry) => entry.leadId === leadId);
  };
  const note = (conversationId: string, values: Partial<NewMessage>) =>
    db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'system',
      type: 'text',
      text: 'Диалог передан менеджеру',
      status: 'received',
      occurredAt: new Date(),
      ...values,
    });

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-lead-tables-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    listener = new pg.Client({ connectionString: inject('databaseUrl') });
    await listener.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  });

  afterEach(async () => {
    await fixtures.clear();
    received.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await pool.end();
  });

  it('keeps a note of the system as received, never as one to send', async () => {
    const conversation = await fixtures.conversation();

    await note(conversation.id, {});

    for (const status of ['queued', 'sent'] as const) {
      expect(await violation(note(conversation.id, { status }))).toEqual({
        code: PgErrorCode.checkViolation,
        constraint: 'messages_direction_status_check',
      });
    }
    expect(
      await violation(note(conversation.id, { author: 'ai', externalId: `test-${randomUUID()}` })),
    ).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'messages_direction_status_check',
    });
  });

  it('knows the statuses and the sources of a lead as the API', () => {
    expect(LEAD_STATUSES).toEqual(API_LEAD_STATUSES);
    expect(LEAD_SOURCES).toEqual(API_LEAD_SOURCES);
  });

  it('announces a lead when it is made, changed or commented, by its ids only', async () => {
    const conversation = await fixtures.conversation({ phone: '996555123456' });
    const [offerId] = await fixtures.offers(kompasId);

    const leadId = await fixtures.lead(conversation, offerId!);
    await db.insert(leadEvents).values({ leadId, toStatus: 'new' });
    const created = await announcedOf(leadId);
    await db.update(leads).set({ status: 'in_progress' }).where(eq(leads.id, leadId));
    await db.update(leads).set({ status: 'in_progress' }).where(eq(leads.id, leadId));
    const changed = await announcedOf(leadId);
    await db
      .insert(leadEvents)
      .values({ leadId, fromStatus: 'in_progress', toStatus: 'in_progress', comment: 'Звонил' });
    const commented = await announcedOf(leadId);

    const ids = { leadId, conversationId: conversation.id };
    expect(created).toEqual([{ type: 'lead.created', ...ids }]);
    expect(changed).toEqual([{ type: 'lead.updated', ...ids }]);
    expect(commented).toEqual([{ type: 'lead.updated', ...ids }]);
  });
});
