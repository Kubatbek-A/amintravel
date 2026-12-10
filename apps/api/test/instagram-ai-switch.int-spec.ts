import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import type { PinoLogger } from 'nestjs-pino';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy, type ContactIdentity } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, messages, settings } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub, type TestSettings } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9956${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** The AI on, its turn due at once. */
const ON: TestSettings = {
  'ai.enabled': true,
  'pace.silenceSeconds': 0,
  'pace.seriesSilenceSeconds': 0,
};
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
  instagramMaxReplyAgeMinutes: 120,
};
const NOTE = 'AI не отвечает в Instagram — диалог передан менеджерам.';

/**
 * «AI отвечает в Instagram» off in «Каналы» (stage 10, part 85 — the owner, 2026-12-10: the AI of
 * Instagram alone could not be stopped), as «AI отвечает на этом номере» of WhatsApp (part 54): a
 * new conversation of Instagram is the managers', one of the AI goes to them at the customer's
 * next message, with a note; no turn starts, «Вернуть AI» is refused, the AI's reply is not
 * queued. WhatsApp is not touched. The setting `instagram.aiEnabled` is read as stored.
 */
describe('«AI отвечает в Instagram» (stage 10, part 85)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let store: ConversationsStore;
  let turns: AiTurns;
  let modes: ConversationModes;
  let outgoing: OutgoingMessages;
  let policy: ContactPolicy;
  const phones: string[] = [];
  const created = new Set<string>();

  const switchInstagram = async (on: boolean) => {
    await db
      .insert(settings)
      .values({ key: 'instagram.aiEnabled', value: on })
      .onConflictDoUpdate({ target: settings.key, set: { value: on } });
  };
  const someone = (): ContactIdentity[] => [
    { kind: 'instagram', externalId: `zernio:conv-${randomUUID()}` },
    { kind: 'instagram_username', externalId: `client.${randomUUID().slice(0, 8)}` },
  ];
  const fromInstagram = (identities: ContactIdentity[], text: string): InboundMessage => ({
    channel: 'instagram',
    identities,
    externalId: `test-ig-ai-${randomUUID()}`,
    type: 'text',
    text,
    occurredAt: new Date(),
  });
  const write = async (message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const notesOf = async (id: string) =>
    (
      await db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, id), eq(messages.author, 'system')))
    ).map((row) => row.text);
  const jobsOf = async (id: string) =>
    (
      await pool.query<{ state: string }>(
        'SELECT state FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
        [AI_REPLY_QUEUE, id],
      )
    ).rows;
  const takeDue = async (id: string) => {
    const { aiDueAt } = await conversationOf(id);
    return turns.take(id, CONDITIONS, new Date((aiDueAt ?? new Date()).getTime() + 100));
  };

  beforeAll(() => {
    const config = loadConfig({
      DATABASE_URL: inject('databaseUrl'),
      ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
      ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
      INSTAGRAM_ALLOWED_USERNAMES: '*',
    });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    policy = new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: phones }]) },
        { warn: () => undefined },
      ),
      config,
    );
    const schedule = new AiTurnSchedule(settingsStub(ON), queue, pool);
    store = new ConversationsStore(pool, policy, schedule);
    turns = new AiTurns(pool, policy, queue, new AiRunLog(db));
    modes = new ConversationModes(pool, schedule);
    outgoing = new OutgoingMessages(pool, policy, queue, settingsStub(ON));
  });

  afterEach(async () => {
    await db.delete(settings).where(eq(settings.key, 'instagram.aiEnabled'));
    phones.length = 0;
    if (created.size === 0) return;
    const ofTest = sql`(SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN ${ofTest}`,
    );
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m WHERE m.conversation_id::text IN ${ofTest})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('starts a new conversation of Instagram with the managers while it is off, with a note once; WhatsApp answers as before', async () => {
    await switchInstagram(false);
    const who = someone();

    const instagram = await write(fromInstagram(who, 'Нужен тур в Дубай'));
    await write(fromInstagram(who, 'На двоих, в мае'));

    expect(await conversationOf(instagram)).toMatchObject({ mode: 'human', aiDueAt: null });
    expect(await jobsOf(instagram)).toEqual([]);
    expect(await notesOf(instagram)).toEqual([NOTE]);
    const phone = numberOf();
    phones.push(phone);
    const whatsapp = await write({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ig-ai-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: new Date(),
    });
    expect(await conversationOf(whatsapp)).toMatchObject({ mode: 'ai', attention: null });
    expect((await conversationOf(whatsapp)).aiDueAt).not.toBeNull();
    expect(await jobsOf(whatsapp)).toHaveLength(1);
  });

  it('hands a conversation of the AI to the managers at the customer’s next message; the turn due does not start', async () => {
    const who = someone();
    const conversationId = await write(fromInstagram(who, 'Здравствуйте'));
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai' });

    await switchInstagram(false);

    expect(await takeDue(conversationId)).toEqual({ kind: 'skipped', reason: 'disabled' });
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai', attention: null });
    await write(fromInstagram(who, 'Алло?'));
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human', aiDueAt: null });
    expect(await notesOf(conversationId)).toEqual([NOTE]);
  });

  it('refuses «Вернуть AI» while it is off; on again, the conversation stays the managers’ until «Вернуть AI»', async () => {
    await switchInstagram(false);
    const who = someone();
    const conversationId = await write(fromInstagram(who, 'Нужен тур'));

    expect(await modes.returnToAi(conversationId)).toBe('ai_off');

    await switchInstagram(true);
    await write(fromInstagram(who, 'Есть кто?'));
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human', aiDueAt: null });
    expect(await modes.returnToAi(conversationId)).toBe('changed');
    const returned = await conversationOf(conversationId);
    expect(returned.mode).toBe('ai');
    expect(returned.aiDueAt).not.toBeNull();
  });

  it('cancels a reply of the AI queued before it was switched off, and hands the conversation to the managers', async () => {
    const conversationId = await write(fromInstagram(someone(), 'Нужен тур'));
    const queued = await outgoing.queueReply({
      conversationId,
      author: 'ai',
      text: 'Подберу варианты',
    });
    if (queued.outcome !== 'queued') throw new Error(queued.outcome);
    await switchInstagram(false);
    const gateway = new TestChannel();
    Object.defineProperty(gateway, 'channel', { value: 'instagram' });

    await new MessageSender(
      db,
      pool,
      [gateway],
      policy,
      queue,
      { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 },
      { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
      settingsStub(ON),
    ).send(queued.messageId, false);

    const [message] = await db.select().from(messages).where(eq(messages.id, queued.messageId));
    expect(message!.status).toBe('cancelled');
    expect(gateway.attempts).toEqual([]);
    expect(gateway.prepared).toEqual([]);
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human' });
    expect(await notesOf(conversationId)).toEqual([NOTE]);
  });

  it('does not queue a reply of the AI while it is off, but its last reply before a manager', async () => {
    const conversationId = await write(fromInstagram(someone(), 'Нужен тур'));
    await switchInstagram(false);

    expect(
      await outgoing.queueReply({ conversationId, author: 'ai', text: 'Подберу варианты' }),
    ).toEqual({ outcome: 'disabled' });
    expect(
      await outgoing.queueReply({
        conversationId,
        author: 'ai',
        text: 'Передаю ваш вопрос менеджеру',
        handoff: { reason: 'ai_failed' },
      }),
    ).toMatchObject({ outcome: 'queued' });
  });
});
