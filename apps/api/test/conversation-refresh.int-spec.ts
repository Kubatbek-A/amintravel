import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { MediaFetcher } from '../src/channels/media-fetcher.js';
import { ConversationRefresher } from '../src/channels/whatsapp/conversation-refresh.js';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import { WahaCallError, type WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import { WhatsAppReconciler } from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `33${tail()}${tail()}`.slice(0, 15);
const PHOTO = Buffer.from('a photo of the passport page');

/** WAHA as a refresh sees it: the session works, the chats' latest messages, the files. */
function fakeWaha(chats: Record<string, unknown[]> = {}) {
  const client = {
    session: () => Promise.resolve({ status: 'WORKING' }),
    recentMessages: (chatId: string) => Promise.resolve(chats[chatId] ?? []),
    mediaUrlOf: () => Promise.resolve('http://waha.test/api/files/default/photo.jpeg'),
    file: () => Promise.resolve({ stream: Readable.from([PHOTO]), mimeType: 'image/jpeg' }),
    contact: () => Promise.resolve({ name: null, pushName: 'Aigul' }),
    profilePictureUrl: () => Promise.resolve(null),
  };
  return client as unknown as WahaClient;
}

/** `conversation.refresh` (stage 3, part 4c): «Обновить» of the «Диалоги» section. */
describe('the refresh of a conversation', () => {
  let pool: pg.Pool;
  let db: Db;
  let root: string;
  let queue: QueueService;
  let contacts: WhatsAppContacts;
  let settings: SettingsService;
  let store: ConversationsStore;
  let listed: string[] = [];
  const numbers: string[] = [];
  const events: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const refresher = (client: WahaClient = fakeWaha()) => {
    const allowList = new ContactAllowList(settings);
    const gateway = new WahaGateway(client, new WahaEventReader(contacts), contacts, queue);
    return new ConversationRefresher(
      db,
      allowList,
      settings,
      contacts,
      new LostMessages(db, settings, contacts),
      new ChannelEventProcessor(
        db,
        [gateway],
        store,
        new MessageChanges(db, pool, allowList),
        queue,
        settings,
        logger,
      ),
      new MediaFetcher(db, [gateway], new LocalFileStorage(root), allowList, logger),
      new WhatsAppReconciler(
        client,
        db,
        new ChannelWatch(db, queue),
        contacts,
        settings,
        queue,
        logger,
      ),
      new WhatsAppProfiles(db, client, null, logger),
      logger,
    );
  };
  /** A listed number WAHA resolved, with its LID. */
  const number = async () => {
    const created = numberOf();
    const lid = lidOf();
    numbers.push(created);
    listed.push(created);
    await contacts.save({ number: created, lid, preexisting: false });
    return { number: created, lid };
  };
  /** A `message.any` the webhook stored (at `receivedAt`; unset — now) and processed. */
  const processedEvent = async (
    message: Record<string, unknown> & { id: string },
    receivedAt?: Date,
  ) => {
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: Date.now(), payload: message },
        processedAt: new Date(),
        ...(receivedAt === undefined ? {} : { receivedAt }),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return row!.id;
  };
  /** The customer's conversation, with a photo whose file failed (as on 2026-10-12). */
  const conversationWithFailedPhoto = async (phone: string, lid: string) => {
    const id = messageIdOf();
    await processedEvent(wamessage({ chat: `${lid}@lid`, id, media: { mimetype: 'image/jpeg' } }));
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'lid', externalId: lid },
      ],
      externalId: id,
      type: 'image',
      text: null,
      occurredAt: new Date(),
      attachments: [{ mimeType: 'image/jpeg' }],
    });
    if (outcome.outcome === 'refused') throw new Error('the number is not listed');
    await db
      .update(attachments)
      .set({ status: 'failed', error: 'the event names no file of WAHA' })
      .where(eq(attachments.messageId, outcome.messageId));
    return outcome.conversationId;
  };
  /** The messages of the channel: a note of the system (a change of the mode) is not one. */
  const messagesOf = (conversationId: string) =>
    db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), ne(messages.author, 'system')));

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    root = await mkdtemp(join(tmpdir(), 'amin-refresh-'));
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    contacts = new WhatsAppContacts(db);
    settings = new SettingsService(
      {
        load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]),
      },
      { warn: () => undefined },
    );
    store = new ConversationsStore(pool, new ContactAllowList(settings));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name IN ('webhook.process', 'media.fetch') AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    if (numbers.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, numbers))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    events.length = 0;
    numbers.length = 0;
    lines.length = 0;
    listed = [];
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await pool.end();
  });

  it('brings back the messages from the phone that were lost, and the failed file, once', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    // Six messages from the phone in the chat by LID, as GOWS gives them, that came to nothing.
    for (let i = 0; i < 6; i += 1) {
      await processedEvent({
        ...wamessage({ chat: `${lid}@lid`, fromMe: true, body: `Ответ ${i}` }),
        to: null,
      });
    }

    const counts = await refresher().refresh({ conversationId });

    expect(counts).toEqual({ conversations: 1, events: 6, messages: 6, files: 1, failed: 0 });
    const stored = await messagesOf(conversationId);
    expect(stored).toHaveLength(7);
    expect(stored.filter((m) => m.author === 'manager' && m.direction === 'out')).toHaveLength(6);
    const [photo] = await db
      .select()
      .from(attachments)
      .where(
        inArray(
          attachments.messageId,
          stored.map((m) => m.id),
        ),
      );
    expect(photo).toMatchObject({ status: 'stored', error: null, size: PHOTO.length });
    const [customer] = await db
      .select()
      .from(customers)
      .innerJoin(conversations, eq(conversations.customerId, customers.id))
      .where(eq(conversations.id, conversationId));
    expect(customer!.customers.whatsappName).toBe('Aigul');
    const line = lines.find((entry) => entry.message === 'conversations refreshed');
    expect(line?.fields).toEqual({ ...counts, all: false });
    expect(JSON.stringify(lines)).not.toContain(phone);
    expect(JSON.stringify(lines)).not.toContain(lid);

    expect(await refresher().refresh({ conversationId })).toEqual({
      conversations: 1,
      events: 0,
      messages: 0,
      files: 0,
      failed: 0,
    });
    expect(await messagesOf(conversationId)).toHaveLength(7);
  });

  it('adds what WhatsApp has of the last day that was never stored', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    const id = messageIdOf();
    const client = fakeWaha({
      [`${phone}@c.us`]: [
        wamessage({ chat: `${phone}@c.us`, id, timestamp: Math.floor(Date.now() / 1000) - 60 }),
      ],
    });

    const counts = await refresher(client).refresh({ conversationId });
    const added = await db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `reconcile:${id}`));
    events.push(...added.map((row) => row.id));

    expect(counts).toMatchObject({ conversations: 1, events: 1, messages: 1 });
    expect((await messagesOf(conversationId)).map((m) => m.externalId)).toContain(id);
  });

  it('leaves a file that is gone, takes back one left waiting, and stops when told to', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    const ofConversation = async () => {
      const [file] = await db
        .select({ id: attachments.id, status: attachments.status })
        .from(attachments)
        .innerJoin(messages, eq(messages.id, attachments.messageId))
        .where(eq(messages.conversationId, conversationId));
      return file!;
    };
    const file = await ofConversation();
    await db
      .update(attachments)
      .set({ error: 'gone: the channel no longer has the file' })
      .where(eq(attachments.id, file.id));

    expect(await refresher().refresh({ conversationId })).toMatchObject({ files: 0 });
    expect(await ofConversation()).toMatchObject({ status: 'failed' });

    // A worker fell between the two steps of an earlier refresh: the file waits for a job that is gone.
    await db
      .update(attachments)
      .set({ status: 'pending', error: null, createdAt: new Date(Date.now() - 10 * 60_000) })
      .where(eq(attachments.id, file.id));
    const aborted = new AbortController();
    aborted.abort();
    expect(await refresher().refresh({}, new Date(), aborted.signal)).toMatchObject({
      conversations: 0,
    });
    expect(await ofConversation()).toMatchObject({ status: 'pending' });

    expect(await refresher().refresh({ conversationId })).toMatchObject({ files: 1 });
    expect(await ofConversation()).toMatchObject({ status: 'stored' });
  });

  it('refreshes every listed conversation, and nothing of a number taken off the list', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const first = await number();
    const second = await number();
    const kept = await conversationWithFailedPhoto(first.number, first.lid);
    const dropped = await conversationWithFailedPhoto(second.number, second.lid);
    for (const { lid } of [first, second]) {
      await processedEvent({ ...wamessage({ chat: `${lid}@lid`, fromMe: true }), to: null });
    }
    listed = [first.number];

    const counts = await refresher().refresh({});

    expect(counts).toEqual({ conversations: 1, events: 1, messages: 1, files: 1, failed: 0 });
    expect(await messagesOf(kept)).toHaveLength(2);
    expect(await messagesOf(dropped)).toHaveLength(1);
    expect(await refresher().refresh({ conversationId: dropped })).toEqual({
      conversations: 0,
      events: 0,
      messages: 0,
      files: 0,
      failed: 0,
    });
    expect(await refresher().refresh({ conversationId: randomUUID() })).toMatchObject({
      conversations: 0,
    });
  });

  it('brings back a message the queue read only after the number was linked again (2026-10-15), and logs what it drops', async () => {
    const linked = new Date();
    await contacts.markConnected(linked);
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    const written = Math.floor(linked.getTime() / 1000) - 5 * 60;
    const lost = messageIdOf();
    await processedEvent(
      wamessage({ chat: `${phone}@c.us`, id: lost, body: 'Да', timestamp: written }),
      new Date(written * 1000 + 1_000),
    );
    // History of the chat WhatsApp brings to the new link: never added.
    const history = messageIdOf();
    await processedEvent(
      wamessage({ chat: `${phone}@c.us`, id: history, body: 'Старое', timestamp: written - 3_600 }),
    );

    const counts = await refresher().refresh({ conversationId });

    expect(counts).toMatchObject({ events: 2, messages: 1, failed: 0 });
    const stored = (await messagesOf(conversationId)).map((m) => m.externalId);
    expect(stored).toContain(lost);
    expect(stored).not.toContain(history);
    const applied = lines
      .filter((line) => line.message === 'channel event applied')
      .map((line) => `${String(line.fields['update'])}: ${String(line.fields['outcome'])}`);
    expect(applied.sort()).toEqual(['dropped: before-connection', 'inbound: created']);
    expect(JSON.stringify(lines)).not.toContain(phone);
    expect(JSON.stringify(lines)).not.toContain('Старое');
  });

  it('fetches no file of a message the customer deleted, and logs how a step failed', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    // WAHA answers for the file with HTTP 500 (as for the deleted photo of 2026-10-12).
    const refusing = {
      ...(fakeWaha() as unknown as Record<string, unknown>),
      file: () => Promise.reject(new WahaCallError('download a file', 500)),
    } as unknown as WahaClient;

    expect(await refresher(refusing).refresh({ conversationId })).toMatchObject({
      files: 0,
      failed: 1,
    });
    expect(lines.filter((line) => line.message === 'refresh step failed')).toEqual([
      {
        message: 'refresh step failed',
        fields: {
          conversationId,
          step: 'file',
          error: 'could not fetch the file: WahaCallError',
          status: 500,
        },
      },
    ]);

    // The customer deleted the message, its file never stored: nothing asks for it any more.
    await db
      .update(messages)
      .set({ deletedAt: new Date() })
      .where(eq(messages.conversationId, conversationId));
    lines.length = 0;

    expect(await refresher(refusing).refresh({ conversationId })).toMatchObject({
      files: 0,
      failed: 0,
    });
    expect(lines.some((line) => line.message === 'refresh step failed')).toBe(false);
  });
});
