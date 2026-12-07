import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelSendError } from '../src/channels/channel-gateway.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelWatch, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
const HOUR = 60 * 60_000;

/** message.send while the channel cannot take a message (stage 3, part 5). */
describe('holding messages for the channel', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let channel: TestChannel;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const allowList = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const sender = (phone: string) =>
    new MessageSender(db, pool, [channel], allowList([phone]), queue, UNLIMITED, logger);

  /** A conversation the customer started; `preexisting` — the account knew them before. */
  const conversationWith = async (phone: string, preexisting = false) => {
    const outcome = await new ConversationsStore(pool, allowList([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(),
      ...(preexisting ? { preexisting } : {}),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    // The AI answers it here, a preexisting contact's too (its conversation starts as a manager's).
    await db
      .update(conversations)
      .set({ mode: 'ai' })
      .where(eq(conversations.id, outcome.conversationId));
    return outcome.conversationId;
  };
  const reply = async (phone: string, conversationId: string) => {
    const outcome = await new OutgoingMessages(
      pool,
      allowList([phone]),
      queue,
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({
      conversationId,
      author: 'ai',
      text: 'Есть тур в Анталью',
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const jobsOf = async (messageId: string) =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'message.send' AND state = 'created' AND data ->> 'messageId' = ${messageId}`,
      )
    ).rows.length;
  const watched = (values: Partial<typeof channelWatch.$inferInsert>) =>
    db
      .insert(channelWatch)
      .values({
        channel: 'whatsapp',
        session: 'WORKING',
        sessionSince: new Date(),
        checkedAt: new Date(),
        ...values,
      })
      .onConflictDoUpdate({
        target: [channelWatch.channel, channelWatch.account],
        set: { session: 'WORKING', restriction: null, restrictedUntil: null, ...values },
      });

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
  });

  beforeEach(() => {
    channel = new TestChannel();
    lines.length = 0;
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    if (created.size === 0) return;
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
  });

  afterAll(async () => {
    await pool.end();
  });

  it('holds a message while the session does not work, then sends it once given back', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await watched({ session: 'SCAN_QR_CODE' });

    await sender(phone).send(messageId, false);

    expect(channel.attempts).toEqual([]);
    const held = await messageOf(messageId);
    expect(held).toMatchObject({ status: 'queued', sendingUntil: null });
    expect(held.heldAt).toBeInstanceOf(Date);
    expect(lines.at(-1)).toEqual({
      message: 'message held',
      fields: { messageId, reason: 'session' },
    });

    await watched({ session: 'WORKING' });
    const before = await jobsOf(messageId);
    expect(await watch.releaseHeld('whatsapp', false)).toBeGreaterThanOrEqual(1);
    expect(await jobsOf(messageId)).toBe(before + 1);
    expect((await messageOf(messageId)).heldAt).toBeNull();
    await sender(phone).send(messageId, false);

    expect(channel.sent.map((sent) => sent.messageId)).toEqual([messageId]);
    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it('clears the wait for the hour of a message the channel holds', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await db
      .update(messages)
      .set({ deferredUntil: new Date(Date.now() + 600_000) })
      .where(eq(messages.id, messageId));
    await watched({ session: 'SCAN_QR_CODE' });

    await sender(phone).send(messageId, false);

    expect(await messageOf(messageId)).toMatchObject({ deferredUntil: null });
    expect((await messageOf(messageId)).heldAt).toBeInstanceOf(Date);
  });

  it('holds a reply to a new contact while WhatsApp restricts the number, and not to a known one', async () => {
    const [fresh, known, old] = [numberOf(), numberOf(), numberOf()];
    const freshReply = await reply(fresh, await conversationWith(fresh));
    const knownConversation = await conversationWith(known);
    await sender(known).send(await reply(known, knownConversation), false);
    const knownReply = await reply(known, knownConversation);
    const oldReply = await reply(old, await conversationWith(old, true));
    await watched({ restriction: 'timelock', restrictedUntil: new Date(Date.now() + HOUR) });

    await sender(fresh).send(freshReply, false);
    await sender(known).send(knownReply, false);
    await sender(old).send(oldReply, false);

    expect((await messageOf(freshReply)).heldAt).toBeInstanceOf(Date);
    expect(channel.sent.map((sent) => sent.messageId)).toContain(knownReply);
    expect(channel.sent.map((sent) => sent.messageId)).toContain(oldReply);
    expect(channel.sent.map((sent) => sent.messageId)).not.toContain(freshReply);

    // Still restricted: the held reply to the new contact stays held.
    expect(await watch.releaseHeld('whatsapp', true)).toBe(0);
    expect((await messageOf(freshReply)).heldAt).toBeInstanceOf(Date);
  });

  it('holds nothing for a restriction that ended', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await watched({ restriction: 'capping', restrictedUntil: new Date(Date.now() - 1_000) });

    await sender(phone).send(messageId, false);

    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it.each(['timelock', 'capping'] as const)(
    'holds a message the channel refused for a restriction (%s), and records it for the channel',
    async (restriction) => {
      const phone = numberOf();
      const messageId = await reply(phone, await conversationWith(phone));
      channel.failures.push(
        new ChannelSendError(
          'WhatsApp restricts messages to new contacts: HTTP 463',
          false,
          false,
          restriction,
        ),
      );

      await sender(phone).send(messageId, false);

      expect(channel.attempts).toHaveLength(1);
      const held = await messageOf(messageId);
      expect(held).toMatchObject({ status: 'queued', sendingUntil: null, error: null });
      expect(held.heldAt).toBeInstanceOf(Date);
      expect(await watch.read('whatsapp')).toMatchObject({
        session: 'WORKING',
        restriction,
        restrictedUntil: expect.any(Date) as Date,
      });
      expect(lines.at(-1)).toEqual({
        message: 'message held',
        fields: { messageId, reason: restriction },
      });
    },
  );

  it('keeps the known end of a restriction a send runs into again', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const until = new Date(Date.now() + 2 * HOUR);
    await watched({ restriction: 'timelock', restrictedUntil: until });
    // A contact the account knew before: the restriction holds nothing of theirs ahead of the send.
    await db
      .update(conversations)
      .set({ preexisting: true })
      .where(eq(conversations.id, (await messageOf(messageId)).conversationId));
    channel.failures.push(new ChannelSendError('restricted', false, false, 'timelock'));

    await sender(phone).send(messageId, false);

    expect(await watch.read('whatsapp')).toMatchObject({
      restriction: 'timelock',
      restrictedUntil: until,
    });
  });

  it('keeps the later end of a restriction of the other kind a send runs into', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const until = new Date(Date.now() + 20 * HOUR);
    await watched({ restriction: 'capping', restrictedUntil: until });
    await db
      .update(conversations)
      .set({ preexisting: true })
      .where(eq(conversations.id, (await messageOf(messageId)).conversationId));
    channel.failures.push(new ChannelSendError('restricted', false, false, 'timelock'));

    await sender(phone).send(messageId, false);

    expect(await watch.read('whatsapp')).toMatchObject({ restrictedUntil: until });
  });

  it('records no reading that would shorten a restriction still ahead', async () => {
    const until = new Date(Date.now() + HOUR);
    await watched({ restriction: 'timelock', restrictedUntil: until });
    const now = new Date();

    await watch.record(
      'whatsapp',
      {
        session: 'WORKING',
        restriction: 'timelock',
        restrictedUntil: new Date(Date.now() + 1_000),
      },
      now,
    );
    expect(await watch.read('whatsapp')).toMatchObject({ restrictedUntil: until });

    await watch.record(
      'whatsapp',
      { session: 'WORKING', restriction: 'capping', restrictedUntil: null },
      now,
    );
    expect(await watch.read('whatsapp')).toMatchObject({ restrictedUntil: until });

    await watch.record(
      'whatsapp',
      { session: 'WORKING', restriction: null, restrictedUntil: null },
      now,
    );
    expect(await watch.read('whatsapp')).toMatchObject({
      restriction: 'capping',
      restrictedUntil: until,
    });
  });

  it('gives a released message back its pace: the typing mark is cleared', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await db
      .update(messages)
      .set({ heldAt: new Date(), typingUntil: new Date(Date.now() - 1_000) })
      .where(eq(messages.id, messageId));
    await watched({ session: 'WORKING' });

    await watch.releaseHeld('whatsapp', false);

    expect(await messageOf(messageId)).toMatchObject({ heldAt: null, typingUntil: null });
  });

  it('records a restriction a send ran into for an hour at least', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('restricted', false, false, 'capping'));
    const before = Date.now();

    await sender(phone).send(messageId, false);

    // A minute of margin: the clock of the database is not this process's.
    const row = await watch.read('whatsapp');
    expect(row?.restrictedUntil?.getTime()).toBeGreaterThanOrEqual(before + HOUR - 60_000);
  });

  it('counts the held messages of the channel', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await watched({ session: 'FAILED' });
    const before = await watch.heldCount('whatsapp');

    await sender(phone).send(messageId, false);

    expect(await watch.heldCount('whatsapp')).toBe(before + 1);
  });
});
