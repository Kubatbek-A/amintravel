import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { type ContactIdentity, ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelWatchRow,
  channelWatch,
  conversations,
  customers,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9962${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => `77${String(Math.floor(Math.random() * 1e13)).padStart(13, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};

/**
 * The turns of the AI while «Отвечать всем» is on (stage 6, part 5): whether the contact is
 * preexisting was decided before its conversation was made, so the turn waits for no mark of
 * `whatsapp_contacts`; a contact known by its LID alone gets "typing…" and the reply at its LID.
 */
describe('the turns of the AI answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  let policy: ContactPolicy;
  const excluded: string[] = [];
  const created = new Set<string>();
  let watch: ChannelWatchRow | undefined;

  /** A conversation of the AI whose customer, named so, wrote a moment ago; its turn due now. */
  const due = async (identities: ContactIdentity[]) => {
    const at = new Date(Date.now() - 1_000);
    const outcome = await new ConversationsStore(pool, policy).recordInbound({
      channel: 'whatsapp',
      identities,
      externalId: `test-ai-turns-all-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: at,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: at })
      .where(eq(conversations.id, outcome.conversationId));
    return outcome.conversationId;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    policy = new ContactPolicy(
      new SettingsService(
        {
          load: () =>
            Promise.resolve([
              { key: 'whatsapp.answerAll', value: true },
              { key: 'whatsapp.excludedNumbers', value: excluded },
            ]),
        },
        { warn: () => undefined },
      ),
    );
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    // What another file left of the watch of the channel (a restriction) must not hold the turns.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    excluded.length = 0;
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  it('takes the turn of a new contact at once: no mark of whatsapp_contacts is waited for', async () => {
    const phone = numberOf();
    const conversationId = await due([{ kind: 'phone', externalId: phone }]);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken', turn: { numbers: [phone] } });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, phone)),
    ).toEqual([]);
  });

  it('shows "typing…" to a contact known by its LID alone at the chat of its LID', async () => {
    const lid = lidOf();
    const conversationId = await due([{ kind: 'lid', externalId: lid }]);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken', turn: { numbers: [`${lid}@lid`] } });
  });

  it('starts no turn for a number excluded after its conversation began', async () => {
    const phone = numberOf();
    const conversationId = await due([{ kind: 'phone', externalId: phone }]);
    excluded.push(phone);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toEqual({ kind: 'skipped', reason: 'not_listed' });
  });
});
