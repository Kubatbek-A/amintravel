import { randomUUID } from 'node:crypto';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender, NO_PHOTO_ADDRESS } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { attachments, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** No limits and no typing: the photos go at once. */
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
const PHOTO_1 = 'https://kompastour.com/useruploads/hotels/h1.jpg';
const PHOTO_2 = 'https://kompastour.com/useruploads/hotels/h2.jpg';

/**
 * The photos of a hotel to the customer (stage 6, part 5c): after the AI's reply, messages of
 * images at their addresses, each with its own job; the sender gives the channel the address.
 */
describe('the photos of a hotel to the customer', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  const created = new Set<string>();
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (numbers: string[]) =>
    new OutgoingMessages(pool, allowListOf(numbers), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (numbers: string[]) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, UNLIMITED, logger);
  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-photos-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-28T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const rowsOf = (conversationId: string) =>
    db
      .select({
        id: messages.id,
        type: messages.type,
        text: messages.text,
        status: messages.status,
        author: messages.author,
        error: messages.error,
      })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt), asc(messages.id));

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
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

  it('queues the photos after the reply as messages of images with the address of each, the hotel as the caption of the first', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: 'Отправляю фото отеля 😊',
      photos: { caption: 'Sunny Bay Resort 4*', urls: [PHOTO_1, PHOTO_2] },
    });

    expect(outcome.outcome).toBe('queued');
    const rows = await rowsOf(conversationId);
    expect(rows.slice(1).map((row) => [row.type, row.text, row.status, row.author])).toEqual([
      ['text', 'Отправляю фото отеля 😊', 'queued', 'ai'],
      ['image', 'Sunny Bay Resort 4*', 'queued', 'ai'],
      ['image', null, 'queued', 'ai'],
    ]);
    const files = await db
      .select({
        messageId: attachments.messageId,
        status: attachments.status,
        sourceUrl: attachments.sourceUrl,
        storageKey: attachments.storageKey,
        mimeType: attachments.mimeType,
      })
      .from(attachments)
      .where(eq(attachments.messageId, rows[2]!.id));
    expect(files).toEqual([
      {
        messageId: rows[2]!.id,
        status: 'linked',
        sourceUrl: PHOTO_1,
        storageKey: null,
        mimeType: 'image/jpeg',
      },
    ]);
    const jobs = await db.execute<{ n: string }>(
      sql`SELECT count(*) AS n FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${[rows[1]!.id, rows[2]!.id, rows[3]!.id]}`,
    );
    expect(jobs.rows[0]!.n).toBe('3');

    // The sender gives the channel the address of the photo and its caption, in order.
    await sender([phone]).send(rows[1]!.id, true);
    await sender([phone]).send(rows[2]!.id, true);
    await sender([phone]).send(rows[3]!.id, true);
    expect(channel.sent.map((message) => [message.text, message.image])).toEqual([
      ['Отправляю фото отеля 😊', undefined],
      ['Sunny Bay Resort 4*', { url: PHOTO_1, mimeType: 'image/jpeg' }],
      ['', { url: PHOTO_2, mimeType: 'image/jpeg' }],
    ]);
    expect((await rowsOf(conversationId)).slice(1).map((row) => row.status)).toEqual([
      'sent',
      'sent',
      'sent',
    ]);
  });

  it('writes under each photo what it shows when they differ: the hotel, its room (stage 10, part 93)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: 'Отправляю фото отеля 😊',
      photos: {
        caption: 'Sunny Bay Resort 4*',
        urls: [PHOTO_1, PHOTO_2],
        captions: ['Sunny Bay Resort 4*', 'Sunny Bay Resort 4* - Номер: Deluxe'],
      },
    });

    const rows = await rowsOf(conversationId);
    expect(rows.slice(1).map((row) => [row.type, row.text])).toEqual([
      ['text', 'Отправляю фото отеля 😊'],
      ['image', 'Sunny Bay Resort 4*'],
      ['image', 'Sunny Bay Resort 4* - Номер: Deluxe'],
    ]);
  });

  it('queues the list of the offers first, the reply after it, then the photos, each a message with its own job (stage 6, part 5g; stage 10, part 55)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const typingSince = new Date(Date.now() - 30_000);
    const LIST = '№1 Sunny Bay Resort 4*\n№2 Blue Sea Hotel 3*';
    const REPLY = 'Подобрала 2 варианта — подборка выше. Какой ближе?';

    const outcome = await outgoing([phone]).queueReply(
      {
        conversationId,
        author: 'ai',
        text: REPLY,
        list: { kind: 'hotels', text: LIST, count: 2 },
        photos: { caption: 'Sunny Bay Resort 4*', urls: [PHOTO_1] },
      },
      { typingSince },
    );

    expect(outcome.outcome).toBe('queued');
    const rows = await rowsOf(conversationId);
    expect(rows.slice(1).map((row) => [row.type, row.text, row.status, row.author])).toEqual([
      ['text', LIST, 'queued', 'ai'],
      ['text', REPLY, 'queued', 'ai'],
      ['image', 'Sunny Bay Resort 4*', 'queued', 'ai'],
    ]);
    // The reply is the one the run points to; the list and the photo are of it (part_of).
    expect(outcome.outcome === 'queued' && outcome.messageId).toBe(rows[2]!.id);
    const parts = await db
      .select({ id: messages.id, partOf: messages.partOf })
      .from(messages)
      .where(inArray(messages.id, [rows[1]!.id, rows[3]!.id]));
    expect(parts.map((row) => row.partOf)).toEqual([rows[2]!.id, rows[2]!.id]);
    const jobs = await db.execute<{ id: string; since: string | null; part: string | null }>(
      sql`SELECT data ->> 'messageId' AS id, data ->> 'typingSince' AS since, data ->> 'listPart' AS part FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${rows.slice(1).map((row) => row.id)}`,
    );
    const job = new Map(jobs.rows.map((one) => [one.id, [one.since, one.part]]));
    expect(job.size).toBe(3);
    // The list first: the customer saw "typing…" all the turn long; the reply after it with the
    // short pause of a list and no typing.
    expect(job.get(rows[1]!.id)).toEqual([typingSince.toISOString(), null]);
    expect(job.get(rows[2]!.id)).toEqual([null, 'true']);

    await sender([phone]).send(rows[1]!.id, true);
    await sender([phone]).send(rows[2]!.id, true);
    await sender([phone]).send(rows[3]!.id, true);
    expect(channel.sent.map((message) => message.text)).toEqual([
      LIST,
      REPLY,
      'Sunny Bay Resort 4*',
    ]);
  });

  it('queues each part of a list of its own, in order, and the reply after the last (stage 9, part 3; stage 10, part 55)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const parts = [
      'Хайнань из Бишкека\n\n№1 Sunny Bay Resort 4★',
      '№2 Blue Sea Hotel 3★\n\nВ стоимость входит: …',
    ];
    const REPLY = 'Подобрала 2 варианта. Какой ближе?';

    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
      list: { kind: 'hotels', text: parts.join('\n\n'), parts, count: 2 },
    });

    expect(outcome.outcome).toBe('queued');
    const rows = await rowsOf(conversationId);
    expect(rows.slice(1).map((row) => [row.text, row.status, row.author])).toEqual([
      [parts[0], 'queued', 'ai'],
      [parts[1], 'queued', 'ai'],
      [REPLY, 'queued', 'ai'],
    ]);
    // The parts after the first and the reply go after the short pause of a list (stage 10, part 32b).
    const marks = await db.execute<{ id: string; part: string | null }>(
      sql`SELECT data ->> 'messageId' AS id, data ->> 'listPart' AS part FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${rows.slice(1).map((row) => row.id)}`,
    );
    expect(new Map(marks.rows.map((row) => [row.id, row.part]))).toEqual(
      new Map([
        [rows[1]!.id, null],
        [rows[2]!.id, 'true'],
        [rows[3]!.id, 'true'],
      ]),
    );
  });

  it('fails a message of an image that has no address instead of sending it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'image',
        text: null,
        status: 'queued',
        occurredAt: sql`now()`,
      })
      .returning({ id: messages.id });

    await sender([phone]).send(message!.id, true);

    expect(channel.sent).toEqual([]);
    const [failed] = (await rowsOf(conversationId)).filter((row) => row.id === message!.id);
    expect(failed).toMatchObject({ status: 'failed', error: NO_PHOTO_ADDRESS });
  });
});
