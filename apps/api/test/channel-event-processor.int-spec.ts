import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  ChannelEventNotReadyError,
  ChannelEventProcessor,
  MISSING_RETRY_WINDOW_MS,
} from '../src/channels/channel-event-processor.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import type pg from 'pg';
import { MessageChanges } from '../src/conversations/message-changes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';
import { TestChannel, type TestChannelEvent } from './support/test-channel.js';

/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e15)).padStart(15, '1');
const idOf = () => `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
const LISTED = numberOf();
const SECOND = numberOf();
const OTHER = numberOf();
const TEXT = 'Хочу тур в Анталью на двоих';
const SOURCE_PREFIX = 'test-processor-';

describe('reading channel events (webhook.process)', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let processor: ChannelEventProcessor;
  const channel = new TestChannel();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const storeEvent = async (test: TestChannelEvent) => {
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: { test },
      })
      .returning({ id: channelEvents.id });
    return row!.id;
  };
  const customerMessage = (
    phone: string,
    overrides: Partial<Extract<TestChannelEvent, { kind: 'message' }>> = {},
  ): TestChannelEvent => ({
    kind: 'message',
    from: 'customer',
    phone,
    id: `false_${phone}@c.us_${idOf()}`,
    text: TEXT,
    at: '2026-10-09T08:00:00Z',
    ...overrides,
  });
  const messagesOf = (externalId: string) =>
    db.select().from(messages).where(eq(messages.externalId, externalId));
  const mediaJobs = async (eventId: string) =>
    (
      await db.execute<{ data: unknown; singleton_key: string }>(
        sql`SELECT data, singleton_key FROM pgboss.job WHERE name = 'media.fetch' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows;
  const processedAt = async (eventId: string) =>
    (
      await db
        .select({ processedAt: channelEvents.processedAt })
        .from(channelEvents)
        .where(eq(channelEvents.id, eventId))
    )[0]?.processedAt;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    // Stored before the application reads its settings for the first time.
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [LISTED, SECOND] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [LISTED, SECOND] } });
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
      warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    processor = new ChannelEventProcessor(
      db,
      [channel],
      app.get(ConversationsStore),
      app.get(MessageChanges),
      app.get(QueueService),
      app.get(SettingsService),
      logger,
    );
  });

  afterEach(async () => {
    const created = (
      await db
        .select({ customerId: customerIdentities.customerId })
        .from(customerIdentities)
        .where(inArray(customerIdentities.externalId, [LISTED, SECOND, OTHER]))
    ).map((row) => row.customerId);
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    const events = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'media.fetch' AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
  });

  afterAll(async () => {
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await app.close();
  });

  it('stores the message of an event, asks for its file and marks the event processed', async () => {
    const id = idOf();
    const eventId = await storeEvent(
      customerMessage(LISTED, {
        id: `false_${LISTED}@c.us_${id}`,
        files: [{ mimeType: 'image/jpeg' }],
        name: 'Айгуль',
      }),
    );

    await processor.process(eventId);

    const [message] = await messagesOf(id);
    expect(message).toMatchObject({
      direction: 'in',
      author: 'customer',
      text: TEXT,
      type: 'image',
    });
    const [file] = await db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, message!.id));
    expect(file).toMatchObject({ position: 0, status: 'pending', mimeType: 'image/jpeg' });
    expect(await mediaJobs(eventId)).toEqual([
      { data: { attachmentId: file!.id, eventId }, singleton_key: file!.id },
    ]);
    expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(lines.at(-1)).toEqual({
      message: 'channel event applied',
      fields: { eventId, update: 'inbound', outcome: 'created' },
    });
  });

  it('applies an event read twice once: one message, one job for its file', async () => {
    const eventId = await storeEvent(
      customerMessage(LISTED, { files: [{ mimeType: 'image/png' }] }),
    );

    await processor.process(eventId);
    // A retry before the event was marked processed: it reads the event again.
    await db.update(channelEvents).set({ processedAt: null }).where(eq(channelEvents.id, eventId));
    await processor.process(eventId);
    await processor.process(eventId);

    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'inbound', outcome: 'duplicate' });
    expect(await mediaJobs(eventId)).toHaveLength(1);
  });

  it('makes one message of two events of one message read at once, by number and by LID', async () => {
    const id = idOf();
    const lid = lidOf();
    const byNumber = await storeEvent(
      customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` }),
    );
    const byLid = await storeEvent(customerMessage(LISTED, { id: `false_${lid}@lid_${id}`, lid }));

    await Promise.all([processor.process(byNumber), processor.process(byLid)]);

    expect(await messagesOf(id)).toHaveLength(1);
    const outcomes = lines
      .filter((line) => [byNumber, byLid].includes(line.fields['eventId'] as string))
      .map((line) => line.fields['outcome'])
      .sort();
    expect(outcomes).toEqual(['created', 'duplicate']);
  });

  it('keeps the newest text when two edits of a message are read at once', async () => {
    const id = idOf();
    await processor.process(
      await storeEvent(customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` })),
    );
    const older = await storeEvent({
      kind: 'edit',
      id,
      text: 'на двоих, в июле',
      at: '2026-10-09T08:01:00Z',
    });
    const newer = await storeEvent({
      kind: 'edit',
      id,
      text: 'на троих, в июле',
      at: '2026-10-09T08:02:00Z',
    });
    const again = await storeEvent({
      kind: 'edit',
      id,
      text: 'на троих, в июле',
      at: '2026-10-09T08:02:00Z',
    });

    await Promise.all([
      processor.process(newer),
      processor.process(older),
      processor.process(again),
    ]);

    const [message] = await messagesOf(id);
    expect(message).toMatchObject({
      text: 'на троих, в июле',
      editedAt: new Date('2026-10-09T08:02:00Z'),
    });
    expect(message!.editHistory.map((version) => version.text)).toContain(TEXT);
    expect(message!.editHistory.filter((version) => version.text === 'на троих, в июле')).toEqual(
      [],
    );
  });

  it('hands the conversation to the manager when a manager writes from the phone', async () => {
    await processor.process(await storeEvent(customerMessage(SECOND)));
    const id = idOf();

    await processor.process(
      await storeEvent({
        kind: 'message',
        from: 'phone',
        phone: SECOND,
        id: `true_${SECOND}@c.us_${id}`,
        text: 'Добрый день, подберу варианты',
        at: '2026-10-09T08:05:00Z',
      }),
    );

    const [message] = await messagesOf(id);
    expect(message).toMatchObject({ direction: 'out', author: 'manager', status: 'sent' });
    const [conversation] = await db
      .select({ mode: conversations.mode })
      .from(conversations)
      .where(eq(conversations.id, message!.conversationId));
    expect(conversation).toEqual({ mode: 'human' });
  });

  it('changes nothing for an edit, a deletion or a receipt of a message not stored on its last attempt, and marks it read', async () => {
    const id = idOf();
    const events = [
      await storeEvent({ kind: 'edit', id, text: 'x', at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];

    for (const eventId of events) await processor.process(eventId, true);

    for (const eventId of events) expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(
      lines
        .filter((line) => events.includes(line.fields['eventId'] as string))
        .map((line) => line.fields['outcome']),
    ).toEqual(['missing', 'missing', 'missing']);
    expect(await messagesOf(id)).toEqual([]);
  });

  it('asks for a retry of a change that overtook its message while the event is young', async () => {
    const id = idOf();
    const edit = await storeEvent({
      kind: 'edit',
      id,
      text: 'Новый текст',
      at: new Date().toISOString(),
    });

    const failure = await processor.process(edit).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventNotReadyError);
    expect(failure).not.toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe(
      `the message the channel event ${edit} changes is not stored yet`,
    );
    expect(await processedAt(edit)).toBeNull();
    await processor.process(
      await storeEvent(
        customerMessage(LISTED, { id, at: new Date(Date.now() - 1_000).toISOString() }),
      ),
    );
    await processor.process(edit);
    expect(await messagesOf(id)).toMatchObject([{ text: 'Новый текст' }]);
    expect(await processedAt(edit)).toBeInstanceOf(Date);
  });

  it('gives up on a change of a message that never came once its event is older than two minutes', async () => {
    const eventId = await storeEvent({
      kind: 'reaction',
      id: idOf(),
      emoji: '👍',
      at: '2026-10-09T08:05:00Z',
    });
    await db
      .update(channelEvents)
      .set({ receivedAt: new Date(Date.now() - MISSING_RETRY_WINDOW_MS - 1_000) })
      .where(eq(channelEvents.id, eventId));

    await processor.process(eventId);

    expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'reaction', outcome: 'missing' });
  });

  it('marks the conversation for a manager when the message is older than the AI answers', async () => {
    const late = idOf();
    await processor.process(
      await storeEvent(
        customerMessage(LISTED, { id: late, at: new Date(Date.now() - 31 * 60_000).toISOString() }),
      ),
    );
    const [message] = await messagesOf(late);
    const conversationOf = async (id: string) =>
      (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

    expect(await conversationOf(message!.conversationId)).toMatchObject({
      attention: 'late_message',
    });

    const fresh = idOf();
    await processor.process(
      await storeEvent(customerMessage(SECOND, { id: fresh, at: new Date().toISOString() })),
    );
    const [other] = await messagesOf(fresh);
    expect(await conversationOf(other!.conversationId)).toMatchObject({ attention: null });
  });

  it('writes nothing for a contact the allow-list does not have, whatever came in', async () => {
    const event = customerMessage(OTHER, { files: [{ mimeType: 'image/jpeg' }] });
    const eventId = await storeEvent(event);

    await processor.process(eventId);

    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'inbound', outcome: 'refused' });
    expect(
      await db.select().from(customerIdentities).where(eq(customerIdentities.externalId, OTHER)),
    ).toEqual([]);
    expect(await mediaJobs(eventId)).toEqual([]);
  });

  it('refuses every kind of event for a number removed from the list after its customer and message exist', async () => {
    let listed = [LISTED];
    const allowList = new ContactAllowList({
      current: () => Promise.resolve(listed),
    } as never);
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    const strict = new ChannelEventProcessor(
      db,
      [new TestChannel()],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      app.get(QueueService),
      app.get(SettingsService),
      {
        info: (fields: Record<string, unknown>) => strictLines.push(fields),
        warn: () => undefined,
      } as unknown as PinoLogger,
    );
    const strictLines: Record<string, unknown>[] = [];
    const id = idOf();
    const first = await storeEvent(customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` }));
    await strict.process(first);
    const before = await messagesOf(id);
    expect(before).toHaveLength(1);
    const count = async () =>
      (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .innerJoin(
            customerIdentities,
            eq(customerIdentities.customerId, conversations.customerId),
          )
          .where(eq(customerIdentities.externalId, LISTED))
      ).length;
    const total = await count();

    listed = [];
    const events = [
      await storeEvent(customerMessage(LISTED, { files: [{ mimeType: 'image/jpeg' }] })),
      await storeEvent({ kind: 'edit', id, text: 'другой текст', at: '2026-10-09T08:03:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:04:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];
    strictLines.length = 0;
    for (const eventId of events) await strict.process(eventId);

    expect(await messagesOf(id)).toEqual(before);
    expect(await count()).toBe(total);
    for (const eventId of events) expect(await mediaJobs(eventId)).toEqual([]);
    expect(strictLines.map((line) => line['outcome'])).toEqual([
      'refused',
      'refused',
      'refused',
      'refused',
    ]);
  });

  it('sends an event of a form its gateway does not read to «Ошибки» at once, named by our id', async () => {
    const eventId = await storeEvent({ kind: 'surprise', phone: LISTED, text: TEXT } as never);

    const failure = await processor.process(eventId).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe(
      `the channel event ${eventId} has a form its gateway does not read`,
    );
    expect(await processedAt(eventId)).toBeNull();
  });

  it("records the customer's reaction to a stored message", async () => {
    const id = idOf();
    await processor.process(await storeEvent(customerMessage(LISTED, { id })));

    const eventId = await storeEvent({
      kind: 'reaction',
      id,
      emoji: '👍',
      at: '2026-10-09T08:05:00Z',
    });
    await processor.process(eventId);

    expect(await messagesOf(id)).toMatchObject([
      { reaction: '👍', reactedAt: new Date('2026-10-09T08:05:00Z') },
    ]);
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'reaction', outcome: 'updated' });
  });

  it('tells the gateway its session works', async () => {
    const eventId = await storeEvent({ kind: 'connected', at: '2026-10-10T08:00:00Z' });

    await processor.process(eventId);

    expect(channel.connections).toContainEqual(new Date('2026-10-10T08:00:00Z'));
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'connected', outcome: 'noted' });
    expect(await processedAt(eventId)).toBeInstanceOf(Date);
  });

  it('tells the gateway its session waits to be paired again', async () => {
    const eventId = await storeEvent({ kind: 'unpaired', at: '2026-10-10T09:00:00Z' });

    await processor.process(eventId);

    expect(channel.unpairings).toContainEqual(new Date('2026-10-10T09:00:00Z'));
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'unpaired', outcome: 'noted' });
  });

  it('warns, by ids only, when a message names one customer by number and another by LID', async () => {
    const lid = lidOf();
    await processor.process(await storeEvent(customerMessage(LISTED)));
    await processor.process(await storeEvent(customerMessage(SECOND, { lid })));

    const eventId = await storeEvent(customerMessage(LISTED, { lid }));
    await processor.process(eventId);

    const warning = lines.find(
      (line) => line.message === 'customer identities name other customers',
    );
    expect(warning?.fields).toEqual({
      eventId,
      customerId: expect.any(String) as unknown,
      otherCustomers: [expect.any(String) as unknown],
    });
    expect(JSON.stringify(warning)).not.toContain(lid);
  });

  it('retries an event the gateway could not read for a passing reason, naming no content', async () => {
    const failing = new TestChannel();
    failing.interpret = () => Promise.reject(new Error(`connection lost reading ${LISTED}`));
    const retried = new ChannelEventProcessor(
      db,
      [failing],
      app.get(ConversationsStore),
      app.get(MessageChanges),
      app.get(QueueService),
      app.get(SettingsService),
      { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
    );
    const eventId = await storeEvent(customerMessage(LISTED));

    const failure = await retried.process(eventId).catch((error: unknown) => error);

    expect(failure).not.toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe('could not read the event: Error');
    expect(await processedAt(eventId)).toBeNull();
  });

  it('skips an event that is no longer stored', async () => {
    const eventId = randomUUID();

    await processor.process(eventId);

    expect(lines.at(-1)).toEqual({
      message: 'channel event skipped: not stored',
      fields: { eventId },
    });
  });

  it('writes no number and no text to the log', async () => {
    await processor.process(await storeEvent(customerMessage(LISTED)));

    const written = JSON.stringify(lines);
    for (const secret of [LISTED, SECOND, OTHER, TEXT]) expect(written).not.toContain(secret);
    expect(
      (
        await db
          .select({ id: channelEvents.id })
          .from(channelEvents)
          .where(and(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`), sql`processed_at is null`))
      ).length,
    ).toBe(0);
  });
});
