import { randomUUID } from 'node:crypto';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import type { ReplyFile } from '../src/conversations/reply-files.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { attachments, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
const PHOTO: ReplyFile = {
  kind: 'image',
  url: 'https://amin.example/api/excursion-files/0193f0aa-0000-7000-8000-000000000001',
  mimeType: 'image/png',
  fileName: 'Великолепный век - Январь–март.png',
  caption: null,
};
const PDF: ReplyFile = {
  kind: 'document',
  url: 'https://amin.example/api/excursion-files/0193f0aa-0000-7000-8000-000000000002',
  mimeType: 'application/pdf',
  fileName: 'Великолепный век - программа.pdf',
  caption: 'Программа тура «Великолепный век»',
};

/**
 * The files of the AI's reply (stage 10, part 99): the photo of a poster after its text among the
 * messages of the list, the PDF of a program after the reply — each a message of its own with an
 * attachment at its address, in the order written, of the reply (`part_of`); the sender gives the
 * channel the address, the name and the caption.
 */
describe('the files of the AI’s reply', () => {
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
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-reply-files-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-12-12T08:00:00Z'),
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
        partOf: messages.partOf,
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

  it('queues the poster, its photo, the next poster, the reply, then the PDF — each of the reply, in order', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const REPLY = 'Это групповые туры с гидом. Какой тур вам ближе?';

    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
      list: {
        kind: 'excursions',
        text: 'Афиша 1\n\nАфиша 2',
        parts: ['Афиша 1', 'Афиша 2'],
        count: 2,
        files: [{ after: 1, file: PHOTO }],
      },
      files: [PDF],
    });

    expect(outcome.outcome).toBe('queued');
    const rows = (await rowsOf(conversationId)).slice(1);
    expect(rows.map((row) => [row.type, row.text])).toEqual([
      ['text', 'Афиша 1'],
      ['image', null],
      ['text', 'Афиша 2'],
      ['text', REPLY],
      ['document', 'Программа тура «Великолепный век»'],
    ]);
    const reply = rows[3]!.id;
    expect(outcome.outcome === 'queued' && outcome.messageId).toBe(reply);
    expect(rows.filter((row) => row.id !== reply).map((row) => row.partOf)).toEqual([
      reply,
      reply,
      reply,
      reply,
    ]);
    const files = await db
      .select({
        messageId: attachments.messageId,
        status: attachments.status,
        sourceUrl: attachments.sourceUrl,
        mimeType: attachments.mimeType,
        fileName: attachments.fileName,
      })
      .from(attachments)
      .where(inArray(attachments.messageId, [rows[1]!.id, rows[4]!.id]))
      .orderBy(asc(attachments.createdAt));
    expect(files).toEqual([
      {
        messageId: rows[1]!.id,
        status: 'linked',
        sourceUrl: PHOTO.url,
        mimeType: 'image/png',
        fileName: PHOTO.fileName,
      },
      {
        messageId: rows[4]!.id,
        status: 'linked',
        sourceUrl: PDF.url,
        mimeType: 'application/pdf',
        fileName: PDF.fileName,
      },
    ]);
    const jobs = await db.execute<{ id: string; part: string | null }>(
      sql`SELECT data ->> 'messageId' AS id, data ->> 'listPart' AS part FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${rows.map((row) => row.id)}`,
    );
    expect(new Map(jobs.rows.map((one) => [one.id, one.part]))).toEqual(
      new Map([
        [rows[0]!.id, null],
        [rows[1]!.id, 'true'],
        [rows[2]!.id, 'true'],
        [rows[3]!.id, 'true'],
        [rows[4]!.id, null],
      ]),
    );

    for (const row of rows) await sender([phone]).send(row.id, true);
    expect(channel.sent.map((message) => [message.text, message.image, message.document])).toEqual([
      ['Афиша 1', undefined, undefined],
      ['', { url: PHOTO.url, mimeType: 'image/png' }, undefined],
      ['Афиша 2', undefined, undefined],
      [REPLY, undefined, undefined],
      [
        'Программа тура «Великолепный век»',
        undefined,
        { url: PDF.url, mimeType: 'application/pdf', fileName: PDF.fileName },
      ],
    ]);
  });
});
