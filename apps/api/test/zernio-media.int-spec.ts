import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ZernioGateway } from '../src/channels/instagram/zernio-gateway.js';
import { MediaFetcher } from '../src/channels/media-fetcher.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

const SOURCE_PREFIX = 'test-zernio-media-';
const VOICE = Buffer.from('a voice message of the customer');
const AUDIO_URL = 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=7&signature=x';

/**
 * A voice message, a photo and a video of a customer of Instagram through Zernio (stage 9, part 3:
 * a message of files alone was dropped, and the customer got no answer at all): the message is
 * kept, its voice message or photo is fetched from Instagram's CDN and stored as WhatsApp's are —
 * the transcription and the description run on it as on any stored file.
 */
describe('the files of the customers of Instagram (Zernio)', () => {
  let pool: pg.Pool;
  let db: Db;
  let root: string;
  let processor: ChannelEventProcessor;
  let fetcher: MediaFetcher;
  let answer: () => Response;
  const asked: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  /** Zernio's event of a customer's message with `files`, stored as the intake keeps it. */
  const storeEvent = async (files: unknown[], text = '') => {
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'instagram',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'message.received',
        payload: {
          address: `zernio:conv-${randomUUID()}`,
          platformMessageId: `mid-${randomUUID()}`,
          text,
          sentAt: Date.now() - 1_000,
          username: 'media.customer',
          attachments: files,
        },
      })
      .returning({ id: channelEvents.id });
    return event!.id;
  };
  const messageOf = async (eventId: string) => {
    const [event] = await db.select().from(channelEvents).where(eq(channelEvents.id, eventId));
    const payload = event!.payload as { platformMessageId: string };
    const [message] = await db
      .select()
      .from(messages)
      .where(eq(messages.externalId, payload.platformMessageId));
    return message!;
  };
  const filesOf = async (messageId: string) =>
    db.select().from(attachments).where(eq(attachments.messageId, messageId));
  const fetchJobs = async (eventId: string) =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'media.fetch' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    root = await mkdtemp(join(tmpdir(), 'amin-zernio-media-'));
    const settings = new SettingsService(
      { load: () => Promise.resolve([]) },
      { warn: () => undefined },
    );
    const policy = new ContactPolicy(
      settings,
      loadConfig({
        DATABASE_URL: inject('databaseUrl'),
        ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
        ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
        ZERNIO_ACCOUNT_ID: '66b2e19d8c3f5a7e9d0b1c2d',
        INSTAGRAM_ALLOWED_USERNAMES: '*',
      }),
    );
    const gateway = new ZernioGateway(
      { sendText: () => Promise.resolve(), sendImage: () => Promise.resolve() },
      Date.now,
      (url) => {
        asked.push(String(url));
        return Promise.resolve(answer());
      },
    );
    processor = new ChannelEventProcessor(
      db,
      [gateway],
      new ConversationsStore(pool, policy),
      new MessageChanges(db, pool, policy),
      new QueueService(createBoss({ pool, role: 'web' })),
      settings,
      logger,
    );
    fetcher = new MediaFetcher(db, [gateway], new LocalFileStorage(root), policy, logger);
  });

  afterEach(async () => {
    const created = (
      await db
        .select({ customerId: customerIdentities.customerId })
        .from(customerIdentities)
        .where(eq(customerIdentities.externalId, 'media.customer'))
    ).map((row) => row.customerId);
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = 'media.fetch' AND data ->> 'eventId' IN (SELECT id::text FROM channel_events WHERE source_id LIKE ${`${SOURCE_PREFIX}%`})`,
    );
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    asked.length = 0;
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await pool.end();
  });

  it('keeps a voice message, fetches it from Instagram at once and stores it as a file', async () => {
    answer = () => new Response(VOICE, { status: 200, headers: { 'content-type': 'audio/mp4' } });
    const eventId = await storeEvent([{ type: 'audio', mimeType: 'audio/mp4', url: AUDIO_URL }]);

    await processor.process(eventId);

    const message = await messageOf(eventId);
    expect(message).toMatchObject({ channel: 'instagram', type: 'audio', text: null });
    const [file] = await filesOf(message.id);
    expect(file).toMatchObject({ status: 'pending', mimeType: 'audio/mp4' });
    expect(await fetchJobs(eventId)).toHaveLength(1);

    await fetcher.fetch({ attachmentId: file!.id, eventId }, false);

    expect(asked).toEqual([AUDIO_URL]);
    const [stored] = await filesOf(message.id);
    expect(stored).toMatchObject({ status: 'stored', size: VOICE.length, mimeType: 'audio/mp4' });
    // No address of a file in the log: only ids.
    expect(JSON.stringify(lines)).not.toContain('fbsbx');
  });

  it('keeps a photo with its caption, and a video as its mark, fetching nothing of it', async () => {
    const photo = await storeEvent(
      [{ type: 'image', url: 'https://scontent.cdninstagram.com/v/1.jpg' }],
      'Такой номер есть?',
    );
    const video = await storeEvent([
      { type: 'video', url: 'https://video.cdninstagram.com/1.mp4' },
    ]);

    await processor.process(photo);
    await processor.process(video);

    const withCaption = await messageOf(photo);
    expect(withCaption).toMatchObject({ type: 'image', text: 'Такой номер есть?' });
    expect(await filesOf(withCaption.id)).toHaveLength(1);
    const clip = await messageOf(video);
    expect(clip).toMatchObject({ type: 'video', text: null });
    expect(await filesOf(clip.id)).toEqual([]);
    expect(await fetchJobs(video)).toEqual([]);
  });

  it('fails a file Instagram no longer has: the turn reads the mark of a voice message not read', async () => {
    answer = () => new Response('', { status: 403 });
    const eventId = await storeEvent([{ type: 'audio', url: AUDIO_URL }]);
    await processor.process(eventId);
    const message = await messageOf(eventId);
    const [file] = await filesOf(message.id);

    await fetcher.fetch({ attachmentId: file!.id, eventId }, false);

    const [failed] = await filesOf(message.id);
    expect(failed!.status).toBe('failed');
    expect(failed!.error).toMatch(/^gone: Instagram no longer has the file: HTTP 403$/u);
  });
});
