import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, MEDIA_WAIT_STEP_MS, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  aiTurns,
  attachments,
  type ChannelWatchRow,
  channelWatch,
  conversations,
  customers,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9964${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
  mediaWaitSeconds: 20,
};

/**
 * A turn waits for the transcript of a voice message of its series (stage 5, part 4): it looks again
 * every 2 s, never past `media.waitSeconds` after it was due, and never for what is not coming.
 */
describe('the turn of the AI and the voice messages of its series', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  const listed: string[] = [];
  const created = new Set<string>();
  let watch: ChannelWatchRow | undefined;

  /**
   * A conversation of the AI whose customer sent a voice message, its turn due `dueAgoMs` ago, its
   * series begun before the message (or after it, with `seriesAfter`).
   */
  const voiceDue = async (options: { dueAgoMs?: number; seriesAfter?: boolean } = {}) => {
    const phone = numberOf();
    listed.push(phone);
    const allowList = new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
        { warn: () => undefined },
      ),
    );
    const outcome = await new ConversationsStore(pool, allowList).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-voice-wait-${randomUUID()}`,
      type: 'audio',
      text: null,
      occurredAt: new Date(Date.now() - 2_000),
      attachments: [{ mimeType: 'audio/ogg; codecs=opus' }],
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({
        aiDueAt: new Date(Date.now() - (options.dueAgoMs ?? 500)),
        aiSeriesStartedAt: new Date(Date.now() + (options.seriesAfter === true ? 60_000 : -60_000)),
      })
      .where(eq(conversations.id, outcome.conversationId));
    await db
      .insert(whatsappContacts)
      .values({ number: phone, preexisting: false })
      .onConflictDoNothing();
    const [file] = await db
      .select({ id: attachments.id })
      .from(attachments)
      .innerJoin(messages, eq(messages.id, attachments.messageId))
      .where(eq(messages.conversationId, outcome.conversationId));
    return { conversationId: outcome.conversationId, attachmentId: file!.id };
  };
  const setFile = (id: string, values: Partial<typeof attachments.$inferInsert>) =>
    db.update(attachments).set(values).where(eq(attachments.id, id));
  const turnsOf = (conversationId: string) =>
    db.select().from(aiTurns).where(eq(aiTurns.conversationId, conversationId));
  const near = (value: Date, expected: number, within = 1_500) =>
    expect(Math.abs(value.getTime() - expected)).toBeLessThanOrEqual(within);

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const allowList = new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
    );
    turns = new AiTurns(
      pool,
      allowList,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    if (listed.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, listed));
      listed.length = 0;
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
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  it('waits while the voice message is fetched, then transcribed, and takes the turn once it is done', async () => {
    const { conversationId, attachmentId } = await voiceDue();
    const before = Date.now();

    const fetching = await turns.take(conversationId, CONDITIONS);
    await setFile(attachmentId, { status: 'stored', storageKey: 'whatsapp/2026/10/test' });
    const queued = await turns.take(conversationId, CONDITIONS);
    await setFile(attachmentId, { extractStatus: 'pending' });
    const transcribing = await turns.take(conversationId, CONDITIONS);
    await setFile(attachmentId, {
      extractStatus: 'done',
      extractedText: 'Хочу в Турцию',
      extractedAt: new Date(),
    });
    const done = await turns.take(conversationId, CONDITIONS);

    for (const outcome of [fetching, queued, transcribing]) {
      expect(outcome).toMatchObject({ kind: 'later', reason: 'media' });
      if (outcome.kind === 'later') near(outcome.at, before + MEDIA_WAIT_STEP_MS);
    }
    expect(done.kind).toBe('taken');
    expect(await turnsOf(conversationId)).toHaveLength(1);
  });

  it('waits no longer than media.waitSeconds after the turn was due', async () => {
    const late = await voiceDue({ dueAgoMs: 21_000 });
    const almost = await voiceDue({ dueAgoMs: 18_500 });

    const taken = await turns.take(late.conversationId, CONDITIONS);
    const last = await turns.take(almost.conversationId, CONDITIONS);

    expect(taken.kind).toBe('taken');
    expect(last).toMatchObject({ kind: 'later', reason: 'media' });
    const [row] = await db
      .select({ aiDueAt: conversations.aiDueAt })
      .from(conversations)
      .where(eq(conversations.id, almost.conversationId));
    if (last.kind === 'later') expect(last.at.getTime()).toBe(row!.aiDueAt!.getTime() + 20_000);
  });

  it('does not wait when voice messages are not transcribed, for a message before its series, or for one that ended without a text', async () => {
    const off = await voiceDue();
    const before = await voiceDue({ seriesAfter: true });
    const skipped = await voiceDue();
    await setFile(skipped.attachmentId, {
      status: 'stored',
      storageKey: 'whatsapp/2026/10/test',
      extractStatus: 'skipped',
      extractError: 'too_long',
      extractedAt: new Date(),
    });

    expect(
      (await turns.take(off.conversationId, { ...CONDITIONS, mediaWaitSeconds: 0 })).kind,
    ).toBe('taken');
    expect((await turns.take(before.conversationId, CONDITIONS)).kind).toBe('taken');
    expect((await turns.take(skipped.conversationId, CONDITIONS)).kind).toBe('taken');
  });
});
