import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, whatsappContacts } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** WhatsApp 30 minutes, Instagram 120 (the defaults of stage 9, part 3). */
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
  instagramMaxReplyAgeMinutes: 120,
};

/**
 * A message of the customer that came late (stage 9, part 3; the audit of 2026-11-13: Instagram's
 * webhook brought three questions 52 minutes late, and the AI answered none of them, silently).
 */
describe('a message of the customer that came late', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  let store: ConversationsStore;
  const phones: string[] = [];
  const created = new Set<string>();

  /** The customer's message `minutesAgo` ago in `channel`; the turn of the conversation due now. */
  const write = async (channel: 'whatsapp' | 'instagram', minutesAgo: number, who?: string) => {
    const person = who ?? (channel === 'whatsapp' ? numberOf() : `ig-${randomUUID()}`);
    if (channel === 'whatsapp' && who === undefined) {
      phones.push(person);
      await db.insert(whatsappContacts).values({ number: person, preexisting: false });
    }
    const at = new Date(Date.now() - minutesAgo * 60_000 - 1_000);
    const message: InboundMessage = {
      channel,
      identities:
        channel === 'whatsapp'
          ? [{ kind: 'phone', externalId: person }]
          : [
              { kind: 'instagram', externalId: person },
              { kind: 'instagram_username', externalId: 'late.customer' },
            ],
      externalId: `test-late-${randomUUID()}`,
      type: 'text',
      text: 'Какой район посоветуете?',
      occurredAt: at,
    };
    const outcome = await store.recordInbound(message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: at })
      .where(eq(conversations.id, outcome.conversationId));
    return { conversationId: outcome.conversationId, person };
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const policy = new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: phones }]) },
        { warn: () => undefined },
      ),
      loadConfig({
        DATABASE_URL: inject('databaseUrl'),
        INSTAGRAM_APP_SECRET: 'test-app-secret-0123456789abcdef',
        INSTAGRAM_VERIFY_TOKEN: 'verify-token-of-the-test-0123456789',
        INSTAGRAM_ACCESS_TOKEN: 'IGAAtest-access-token-0123456789abcdef',
        INSTAGRAM_ACCOUNT_ID: '17841400000000001',
        INSTAGRAM_ALLOWED_USERNAMES: '*',
      }),
    );
    store = new ConversationsStore(pool, policy);
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
  });

  afterEach(async () => {
    if (phones.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, phones));
      phones.length = 0;
    }
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('is answered in Instagram 52 minutes late, within its 120', async () => {
    const { conversationId } = await write('instagram', 52);

    expect(await turns.take(conversationId, CONDITIONS)).toMatchObject({ kind: 'taken' });
    expect((await conversationOf(conversationId)).attention).toBeNull();
  });

  it('is not answered in Instagram 130 minutes late: the conversation is marked for a manager, once', async () => {
    const { conversationId } = await write('instagram', 130);

    expect(await turns.take(conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'late',
    });
    const marked = await conversationOf(conversationId);
    expect(marked.attention).toBe('late_message');
    // Another job of it: the mark stays the one it was.
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: new Date() })
      .where(eq(conversations.id, conversationId));
    expect(await turns.take(conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'attention',
    });
    expect((await conversationOf(conversationId)).attentionAt).toEqual(marked.attentionAt);
  });

  it('is not answered in WhatsApp 40 minutes late, past its 30', async () => {
    const { conversationId } = await write('whatsapp', 40);

    expect(await turns.take(conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'late',
    });
    expect((await conversationOf(conversationId)).attention).toBe('late_message');
  });

  it('is answered with the message the customer wrote in time after it: one turn reads both', async () => {
    const { conversationId, person } = await write('whatsapp', 40);
    await turns.take(conversationId, CONDITIONS);

    await write('whatsapp', 0, person);
    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken' });
    expect(await turns.take(conversationId, CONDITIONS)).toMatchObject({ kind: 'later' });
    expect(await conversationOf(conversationId)).toMatchObject({
      attention: null,
      attentionAt: null,
    });
  });
});
