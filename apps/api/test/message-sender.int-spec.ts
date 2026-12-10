import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelSendError } from '../src/channels/channel-gateway.js';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { MessageSender, SEND_LEASE_MS, UNKNOWN_OUTCOME } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  managers,
  messages,
  whatsappAccounts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';
const SOURCE_PREFIX = 'test-sender-';
/** Polls a condition every 10 ms, for up to 5 s. */
async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !condition(); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  if (!condition()) throw new Error('timed out');
}

/** No limits and no typing: the tests of the pace and of typing say what they hold back. */
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };

describe('sending messages (message.send)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  let managerId: string;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (numbers: string[]) =>
    new OutgoingMessages(pool, allowListOf(numbers), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (
    numbers: string[],
    pace = UNLIMITED,
    settings?: Pick<SettingsService, 'current'>,
  ) => new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger, settings);
  const modes = () => new ConversationModes(pool);

  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-sender-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const aiReply = async (phone: string, conversationId: string) => {
    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const modeOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!.mode;
  /** When the jobs of the message start, earliest first. */
  const startsOf = async (messageId: string) =>
    (
      await db.execute<{ start_after: string }>(
        sql`SELECT start_after FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId} ORDER BY start_after`,
      )
    ).rows.map((row) => new Date(row.start_after).getTime());

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    const [manager] = await db
      .insert(managers)
      .values({
        username: `sender-${randomUUID().slice(0, 13)}`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, [...created]))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('sends a queued message once, with the channel id it stored before sending', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));

    await sender([phone]).send(messageId, false);
    await sender([phone]).send(messageId, false);

    const message = await messageOf(messageId);
    expect(message.status).toBe('sent');
    expect(message.externalId).toMatch(/^3EB0[0-9A-F]{16}$/);
    expect(channel.sent).toEqual([
      {
        account: 1,
        messageId,
        externalId: message.externalId,
        numbers: [phone],
        text: REPLY,
      },
    ]);
    expect(channel.idsGiven).toBe(1);
  });

  it('sends every attempt with the same channel id', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('the gateway did not answer', true));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow(
      'the gateway did not answer',
    );
    const { externalId } = await messageOf(messageId);
    await sender([phone]).send(messageId, false);

    expect(channel.attempts.map((attempt) => attempt.externalId)).toEqual([externalId, externalId]);
    expect(channel.idsGiven).toBe(1);
    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it('takes the echo of our own message for a repeat, not for a message from the phone', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const first = await aiReply(phone, conversationId);
    await sender([phone]).send(first, false);
    const second = await aiReply(phone, conversationId);
    const { externalId } = await messageOf(first);
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: {
          test: {
            kind: 'message',
            from: 'phone',
            phone,
            // As WAHA gives our own message back: the chat, then the id we sent it with.
            id: `true_${phone}@c.us_${externalId}`,
            text: REPLY,
            at: '2026-10-09T08:01:00Z',
          },
        },
      })
      .returning({ id: channelEvents.id });
    const allowList = allowListOf([phone]);
    const processor = new ChannelEventProcessor(
      db,
      [channel],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      queue,
      new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
      logger,
    );

    await processor.process(event!.id);

    expect(lines.at(-1)!.fields).toEqual({
      eventId: event!.id,
      update: 'from-phone',
      outcome: 'duplicate',
    });
    expect(await modeOf(conversationId)).toBe('ai');
    expect((await messageOf(second)).status).toBe('queued');
    expect(
      await db.select().from(messages).where(eq(messages.conversationId, conversationId)),
    ).toHaveLength(3);
  });

  it('does not send an AI reply once a manager took the conversation', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const cancelled = await aiReply(phone, conversationId);
    const stillQueued = await aiReply(phone, conversationId);
    await modes().takeOver(conversationId, managerId);
    // A reply queued before the takeover that the takeover did not see (mode changed directly).
    await db.update(messages).set({ status: 'queued' }).where(eq(messages.id, stillQueued));

    await sender([phone]).send(cancelled, false);
    await sender([phone]).send(stillQueued, false);

    expect(channel.attempts).toEqual([]);
    expect((await messageOf(cancelled)).status).toBe('cancelled');
    expect((await messageOf(stillQueued)).status).toBe('cancelled');
  });

  /**
   * The AI switched off after it queued its replies (stage 10, part 85 — the owner, 2026-12-10:
   * the emergency stop must stop what is queued too).
   */
  describe('the AI switched off after its reply was queued (stage 10, part 85)', () => {
    const off = settingsStub({ 'ai.enabled': false });
    const notesOf = async (conversationId: string) =>
      (
        await db
          .select({ text: messages.text })
          .from(messages)
          .where(
            sql`${messages.conversationId} = ${conversationId} and ${messages.author} = 'system'`,
          )
      ).map((row) => row.text);

    it('cancels the AI’s replies not sent yet, types and sends nothing, and leaves a note; the conversation stays the AI’s', async () => {
      const phone = numberOf();
      const conversationId = await conversationWith(phone);
      const first = await aiReply(phone, conversationId);
      const second = await aiReply(phone, conversationId);

      await sender([phone], UNLIMITED, off).send(first, false);
      await sender([phone], UNLIMITED, off).send(second, false);

      expect((await messageOf(first)).status).toBe('cancelled');
      expect((await messageOf(second)).status).toBe('cancelled');
      expect(channel.attempts).toEqual([]);
      expect(channel.prepared).toEqual([]);
      expect(await modeOf(conversationId)).toBe('ai');
      expect(await notesOf(conversationId)).toEqual([
        'AI выключен («AI отвечает клиентам») — его ответ клиенту не отправлен. Ответьте клиенту сами.',
      ]);
    });

    it('sends the AI’s last reply before a manager and a manager’s reply while the AI is off', async () => {
      const phone = numberOf();
      const conversationId = await conversationWith(phone);
      const handoff = await outgoing([phone]).queueReply({
        conversationId,
        author: 'ai',
        text: 'Передаю ваш вопрос менеджеру',
        handoff: { reason: 'ai_failed' },
      });
      if (handoff.outcome !== 'queued') throw new Error(handoff.outcome);

      await sender([phone], UNLIMITED, off).send(handoff.messageId, false);
      const manager = await outgoing([phone]).queueReply({
        conversationId,
        author: 'manager',
        managerId,
        text: 'Здравствуйте! Я менеджер, помогу.',
      });
      if (manager.outcome !== 'queued') throw new Error(manager.outcome);
      await sender([phone], UNLIMITED, off).send(manager.messageId, false);

      expect((await messageOf(handoff.messageId)).status).toBe('sent');
      expect((await messageOf(manager.messageId)).status).toBe('sent');
      expect(channel.sent.map((message) => message.text)).toEqual([
        'Передаю ваш вопрос менеджеру',
        'Здравствуйте! Я менеджер, помогу.',
      ]);
    });

    it('cancels the AI’s reply of a number switched off and hands its conversation to the managers', async () => {
      const phone = numberOf();
      const conversationId = await conversationWith(phone);
      const messageId = await aiReply(phone, conversationId);
      await db.update(whatsappAccounts).set({ aiEnabled: false }).where(eq(whatsappAccounts.id, 1));
      try {
        await sender([phone]).send(messageId, false);
      } finally {
        await db
          .update(whatsappAccounts)
          .set({ aiEnabled: true })
          .where(eq(whatsappAccounts.id, 1));
      }

      expect((await messageOf(messageId)).status).toBe('cancelled');
      expect(channel.attempts).toEqual([]);
      expect(await modeOf(conversationId)).toBe('human');
      expect(await notesOf(conversationId)).toEqual([
        'AI не отвечает на этом номере WhatsApp — диалог передан менеджерам.',
      ]);
    });
  });

  it('sends nothing to a contact the allow-list no longer has', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));

    await sender([numberOf()]).send(messageId, false);

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'the contact is not on the allow-list',
    });
  });

  it('fails a message the channel refused for good, and sends the job to «Ошибки» at once', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('the channel refused the message', false));

    const failure = await sender([phone])
      .send(messageId, false)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe('the channel refused the message');
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'the channel refused the message',
    });
  });

  it('retries a passing failure, and fails the message on the last attempt', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new Error('socket hang up'), new Error('socket hang up'));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow(
      'could not send the message: Error',
    );
    expect((await messageOf(messageId)).status).toBe('queued');
    await expect(sender([phone]).send(messageId, true)).rejects.toThrow(
      'could not send the message: Error',
    );

    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'the channel did not take the message',
    });
  });

  it('waits out the limit of a channel 30 s, 2 min and 10 min, then fails the message (stage 9, part 3)', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    const limited = () =>
      new ChannelSendError('Instagram limits the rate of messages', true, false, undefined, true);
    const waits: number[] = [];

    for (const [count, delay] of [
      [0, 30_000],
      [1, 120_000],
      [2, 600_000],
    ] as const) {
      channel.failures.push(limited());
      const before = Date.now();
      await sender([phone]).send(messageId, false, false, undefined, count);
      expect((await messageOf(messageId)).status).toBe('queued');
      const jobs = await db.execute<{ start_after: string; waits: string }>(
        sql`SELECT start_after, data ->> 'rateLimitWaits' AS waits FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId} AND data ->> 'rateLimitWaits' = ${String(count + 1)}`,
      );
      expect(jobs.rows).toHaveLength(1);
      const at = new Date(jobs.rows[0]!.start_after).getTime();
      expect(at - before).toBeGreaterThanOrEqual(delay - 1_000);
      expect(at - before).toBeLessThan(delay + 5_000);
      waits.push(count);
    }
    channel.failures.push(limited());
    const failure = await sender([phone])
      .send(messageId, false, false, undefined, 3)
      .catch((error: unknown) => error);

    expect(waits).toEqual([0, 1, 2]);
    expect(failure).toBeInstanceOf(TerminalJobError);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'Instagram limits the rate of messages',
    });
  });

  it('holds the next message of the conversation back while an earlier one waits out the limit (stage 9, part 3)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const first = await aiReply(phone, conversationId);
    const second = await aiReply(phone, conversationId);
    channel.failures.push(
      new ChannelSendError('Instagram limits the rate of messages', true, false, undefined, true),
    );

    await sender([phone]).send(first, false);
    expect((await messageOf(first)).status).toBe('queued');
    await sender([phone]).send(second, false);

    // The second waits for the first: nothing sent yet.
    expect((await messageOf(second)).status).toBe('queued');
    expect(channel.sent).toEqual([]);
    // The limit over: the first goes, then the second.
    await sender([phone]).send(first, false, false, undefined, 1);
    await sender([phone]).send(second, false);
    expect(channel.sent.map((message) => message.messageId)).toEqual([first, second]);
  });

  it('does not hold the next message back behind an earlier one typed whose job is gone', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const first = await aiReply(phone, conversationId);
    const second = await aiReply(phone, conversationId);
    channel.failures.push(
      new ChannelSendError('Instagram limits the rate of messages', true, false, undefined, true),
    );
    await sender([phone]).send(first, false);
    expect(await messageOf(first)).toMatchObject({ status: 'queued', sendingUntil: null });
    // Its jobs lost (dead-lettered after its retries, the worker gone): nothing will send it.
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${first}`,
    );

    await sender([phone]).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([second]);
    expect((await messageOf(second)).status).toBe('sent');
  });

  it('fails a message the channel gives no id for on the last attempt, and sends nothing', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.newMessageId = () => Promise.reject(new Error('the gateway did not answer'));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow(
      'could not get an id for the message: Error',
    );
    expect((await messageOf(messageId)).status).toBe('queued');
    await expect(sender([phone]).send(messageId, true)).rejects.toThrow(
      'could not get an id for the message: Error',
    );

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      externalId: null,
      error: 'the channel gave no id for the message',
    });
  });

  it('records a message a manager cancelled while it was on its way as sent: the channel has it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await aiReply(phone, conversationId);
    channel.beforeSend = async () => {
      await modes().takeOver(conversationId, managerId);
    };

    await sender([phone]).send(messageId, false);

    expect(channel.sent).toHaveLength(1);
    expect((await messageOf(messageId)).status).toBe('sent');
    expect(await modeOf(conversationId)).toBe('human');
  });

  it('applies a send and a takeover at once one after the other, every time', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    for (let round = 0; round < 10; round += 1) {
      const messageId = await aiReply(phone, conversationId);
      await Promise.all([
        sender([phone]).send(messageId, false),
        modes().takeOver(conversationId, managerId),
      ]);
      const { status } = await messageOf(messageId);
      const sent = channel.sent.some((message) => message.messageId === messageId);
      expect(status).toBe(sent ? 'sent' : 'cancelled');
      await modes().returnToAi(conversationId);
    }
  });

  it('holds a message over the pace back, with a job of its own that starts when the pace allows', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const pace: SendPace = { ...UNLIMITED, gapMs: 60_000 };
    const first = await aiReply(phone, conversationId);
    await sender([phone], pace).send(first, false);
    const second = await aiReply(phone, conversationId);

    await sender([phone], pace).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    expect((await messageOf(second)).status).toBe('queued');
    const until = (await messageOf(first)).occurredAt.getTime() + 60_000;
    const starts = await startsOf(second);
    expect(starts).toHaveLength(2);
    expect(starts[1]).toBe(until);
    expect(lines.at(-1)).toEqual({
      message: 'message deferred',
      fields: { messageId: second, until: new Date(until).toISOString() },
    });
  });

  it('dates a message by when it went out, and the conversation with it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await aiReply(phone, conversationId);
    const before = Date.now();

    await sender([phone]).send(messageId, false);

    const { occurredAt } = await messageOf(messageId);
    expect(occurredAt.getTime()).toBeGreaterThanOrEqual(before);
    const [conversation] = await db
      .select({ lastMessageAt: conversations.lastMessageAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(conversation!.lastMessageAt).toEqual(occurredAt);
  });

  it('sends only to the numbers of the customer the allow-list has', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const [conversation] = await db
      .select({ customerId: conversations.customerId })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    const other = numberOf();
    await db.insert(customerIdentities).values([
      {
        customerId: conversation!.customerId,
        channel: 'whatsapp',
        kind: 'phone',
        externalId: other,
      },
      {
        customerId: conversation!.customerId,
        channel: 'whatsapp',
        kind: 'lid',
        externalId: '7700',
      },
    ]);
    const messageId = await aiReply(phone, conversationId);

    await sender([phone]).send(messageId, false);

    expect(channel.sent.map((message) => message.numbers)).toEqual([[phone]]);
  });

  it('sends a message once when two attempts of it run at once', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    // The first attempt holds its send until the second one has made its claim.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    channel.beforeSend = () => held;

    const first = sender([phone]).send(messageId, false);
    await waitFor(() => channel.attempts.length === 1);
    await sender([phone]).send(messageId, false);
    release();
    await first;

    expect(channel.attempts).toHaveLength(1);
    expect(await messageOf(messageId)).toMatchObject({ status: 'sent', sendingUntil: null });
    expect(lines.some((line) => line.message === 'message deferred')).toBe(true);
  });

  it('sends a message once whichever of many attempts at once wins', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));

    await Promise.all(Array.from({ length: 5 }, () => sender([phone]).send(messageId, false)));

    expect(channel.attempts).toHaveLength(1);
    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it('does not send again a message whose attempt ended without a word, and says why', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    await sender([phone]).send(messageId, false);
    // As if the worker was killed after the channel took it, before `sent` was written.
    await db
      .update(messages)
      .set({ status: 'queued', sendingUntil: new Date(Date.now() - 1_000) })
      .where(eq(messages.id, messageId));
    channel.attempts.length = 0;

    await sender([phone]).send(messageId, true);

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: UNKNOWN_OUTCOME,
      sendingUntil: null,
    });
  });

  it('does not send again a message whose send timed out, and says why', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('WAHA did not answer', false, true));

    const failure = await sender([phone])
      .send(messageId, false)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: UNKNOWN_OUTCOME,
      sendingUntil: null,
    });
    await sender([phone]).send(messageId, false);
    expect(channel.attempts).toHaveLength(1);
  });

  it('lets a guard job fail a message whose lease is over, and never send', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    await db
      .update(messages)
      .set({ externalId: '3EB0AABBCCDD', sendingUntil: new Date(Date.now() - 1_000) })
      .where(eq(messages.id, messageId));

    await sender([phone]).send(messageId, false, true);

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: UNKNOWN_OUTCOME,
      sendingUntil: null,
    });
  });

  it('lets a guard job leave a message alone whose lease was given back or is not over', async () => {
    const phone = numberOf();
    const given = await aiReply(phone, await conversationWith(phone));
    const held = await aiReply(phone, await conversationWith(phone));
    await db
      .update(messages)
      .set({ externalId: '3EB0AABBCCEE', sendingUntil: new Date(Date.now() + SEND_LEASE_MS) })
      .where(eq(messages.id, held));

    await sender([phone]).send(given, false, true);
    await sender([phone]).send(held, false, true);

    expect(channel.attempts).toEqual([]);
    expect((await messageOf(given)).status).toBe('queued');
    expect((await messageOf(held)).status).toBe('queued');
  });

  it('leaves a guard job for the end of the lease of every send', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    const before = Date.now();

    await sender([phone]).send(messageId, true);

    const starts = await startsOf(messageId);
    expect(starts).toHaveLength(2);
    expect(starts[1]).toBeGreaterThanOrEqual(before + SEND_LEASE_MS + 5_000);
    expect(starts[1]).toBeLessThanOrEqual(Date.now() + SEND_LEASE_MS + 5_000);
    // The guard finds the message sent and does nothing.
    await sender([phone]).send(messageId, false);
    expect(channel.attempts).toHaveLength(1);
  });

  it('gives the lease back when the channel did not take the message', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('the gateway did not answer', true));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow();

    expect(await messageOf(messageId)).toMatchObject({ status: 'queued', sendingUntil: null });
  });

  it('does not send an AI reply a manager took between the claim and the send', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await aiReply(phone, conversationId);
    channel.beforePrepare = async () => {
      await modes().takeOver(conversationId, managerId);
    };
    const pace: SendPace = {
      ...UNLIMITED,
      typing: { minMs: 500, perCharMs: 0, maxMs: 500, jitterMs: 0 },
    };

    await sender([phone], pace).send(messageId, false);

    expect(channel.prepared).toHaveLength(1);
    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({ status: 'cancelled', sendingUntil: null });
  });

  it('shows typing first and sends when the typing is over, by a job of its own', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    const pace: SendPace = {
      ...UNLIMITED,
      typing: { minMs: 3_000, perCharMs: 0, maxMs: 3_000, jitterMs: 0 },
    };
    const before = Date.now();

    await sender([phone], pace).send(messageId, false);

    expect(channel.prepared.map((message) => message.messageId)).toEqual([messageId]);
    expect(channel.attempts).toEqual([]);
    const { typingUntil, occurredAt } = await messageOf(messageId);
    expect(typingUntil!.getTime()).toBeGreaterThanOrEqual(before + 3_000);
    expect(occurredAt).toEqual(typingUntil);
    expect((await startsOf(messageId)).at(-1)).toBe(typingUntil!.getTime());
    // A job that comes early waits for the end of the typing.
    await sender([phone], pace).send(messageId, false);
    expect(channel.attempts).toEqual([]);

    await db
      .update(messages)
      .set({ typingUntil: new Date(Date.now() - 100) })
      .where(eq(messages.id, messageId));
    await sender([phone], pace).send(messageId, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
    expect(channel.prepared).toHaveLength(1);
  });

  it('sends even when the typing could not be shown, and logs no text of it', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.beforePrepare = () => Promise.reject(new Error(`chat ${phone}@c.us: no`));
    const pace: SendPace = {
      ...UNLIMITED,
      typing: { minMs: 500, perCharMs: 0, maxMs: 500, jitterMs: 0 },
    };

    await sender([phone], pace).send(messageId, false);

    expect(channel.sent).toHaveLength(1);
    expect(lines.find((line) => line.message === 'message typing not shown')).toEqual({
      message: 'message typing not shown',
      fields: { messageId, reason: 'Error' },
    });
  });

  it('writes neither the number nor the text to the log', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    await sender([phone]).send(messageId, false);

    const written = JSON.stringify(lines);
    expect(written).not.toContain(phone);
    expect(written).not.toContain(REPLY);
  });
});
