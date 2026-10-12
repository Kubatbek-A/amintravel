import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MEDIA_MAX_BYTES, MediaFetcher } from '../src/channels/media-fetcher.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { attachments, channelEvents, conversations, customers } from '../src/db/schema.js';
import type { FileStorage } from '../src/files/file-storage.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const SOURCE_PREFIX = 'test-media-';
const PHOTO = Buffer.from('a photo of the passport page');

describe('fetching the files of messages (media.fetch)', () => {
  let pool: pg.Pool;
  let db: Db;
  let root: string;
  let channel: TestChannel;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const fetcher = (numbers: string[], storage: FileStorage | null = new LocalFileStorage(root)) =>
    new MediaFetcher(db, [channel], storage, allowListOf(numbers), logger);

  /** A customer's message with one photo, as webhook.process stores it, and its event. */
  const photoMessage = async (phone: string) => {
    const store = new ConversationsStore(pool, allowListOf([phone]));
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-media-${randomUUID()}`,
      type: 'image',
      text: null,
      occurredAt: new Date('2026-10-09T08:00:00Z'),
      attachments: [{ mimeType: 'image/jpeg' }],
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    const [file] = await db
      .select({ id: attachments.id })
      .from(attachments)
      .where(eq(attachments.messageId, outcome.messageId));
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: { test: { kind: 'nothing' } },
      })
      .returning({ id: channelEvents.id });
    return { attachmentId: file!.id, eventId: event!.id };
  };
  const attachmentOf = async (id: string) =>
    (await db.select().from(attachments).where(eq(attachments.id, id)))[0]!;
  /** The directory of the files of the month the attachment was written in. */
  const monthOf = async (id: string) =>
    (await attachmentOf(id)).createdAt.toISOString().slice(0, 7).replace('-', '/');

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    root = await mkdtemp(join(tmpdir(), 'amin-media-'));
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await pool.end();
  });

  it('stores the file under a key that names only the channel, the month and the attachment', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);

    await fetcher([phone]).fetch(job, false);

    const key = `whatsapp/${await monthOf(job.attachmentId)}/${job.attachmentId}`;
    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'stored',
      storageKey: key,
      size: PHOTO.length,
      mimeType: 'image/jpeg',
      error: null,
    });
    expect(await readFile(join(root, key))).toEqual(PHOTO);
    expect(lines.at(-1)).toEqual({
      message: 'file stored',
      fields: { attachmentId: job.attachmentId, size: PHOTO.length },
    });
  });

  it('leaves a stored file alone when the job runs again', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);
    await fetcher([phone]).fetch(job, false);
    const stored = await attachmentOf(job.attachmentId);
    channel.files.set(`${job.eventId}:0`, Buffer.from('something else'));

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toEqual(stored);
    expect(await readFile(join(root, stored.storageKey!))).toEqual(PHOTO);
  });

  it('fetches nothing for a contact the allow-list no longer has', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);

    await fetcher([numberOf()]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      storageKey: null,
      error: 'the contact is not on the allow-list',
    });
  });

  it('removes the file when the attachment was failed while it was being written', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);
    const local = new LocalFileStorage(root);
    const storage: FileStorage = {
      put: async (key, source, options) => {
        const written = await local.put(key, source, options);
        await db
          .update(attachments)
          .set({ status: 'failed', error: 'failed meanwhile' })
          .where(eq(attachments.id, job.attachmentId));
        return written;
      },
      read: (key) => local.read(key),
      remove: (key) => local.remove(key),
    };
    const key = `whatsapp/${await monthOf(job.attachmentId)}/${job.attachmentId}`;

    await fetcher([phone], storage).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      storageKey: null,
    });
    await expect(readFile(join(root, key))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('removes the file and keeps the database error when the update fails after the write', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);
    const key = `whatsapp/${await monthOf(job.attachmentId)}/${job.attachmentId}`;
    const broken = new Proxy(db, {
      get: (target, property, receiver): unknown =>
        property === 'update'
          ? () => {
              throw new Error('database blip');
            }
          : Reflect.get(target, property, receiver),
    });

    const failure = await new MediaFetcher(
      broken,
      [channel],
      new LocalFileStorage(root),
      allowListOf([phone]),
      logger,
    )
      .fetch(job, true)
      .catch((error: unknown) => error);

    expect((failure as Error).message).toBe('database blip');
    await expect(readFile(join(root, key))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('fails the attachment for good when the channel no longer has the file', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'gone: the channel no longer has the file',
    });
  });

  it('fails the attachment of a file over the limit and keeps nothing of it', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, Buffer.alloc(MEDIA_MAX_BYTES + 1));

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      storageKey: null,
      error: `gone: the file is larger than ${MEDIA_MAX_BYTES} bytes`,
    });
    const files = await readdir(join(root, 'whatsapp', await monthOf(job.attachmentId))).catch(
      () => [],
    );
    expect(files.filter((name) => name.startsWith(job.attachmentId))).toEqual([]);
  });

  it('retries a failure of the channel, and fails the attachment on the last attempt', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.fetchMedia = () =>
      Promise.resolve({
        stream: new Readable({
          read() {
            this.destroy(new Error('connection reset by the gateway'));
          },
        }),
      });

    await expect(fetcher([phone]).fetch(job, false)).rejects.toThrow(
      'could not fetch the file: Error',
    );
    expect(await attachmentOf(job.attachmentId)).toMatchObject({ status: 'pending' });

    await expect(fetcher([phone]).fetch(job, true)).rejects.toThrow(
      'could not fetch the file: Error',
    );
    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'the file could not be fetched',
    });
  });

  it('gives up on a file that never ends after the timeout, and keeps nothing of it', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.fetchMedia = () => Promise.resolve({ stream: new Readable({ read() {} }) });
    const slow = fetcher([phone]);
    slow.timeoutMs = 100;

    await expect(slow.fetch(job, false)).rejects.toThrow('could not fetch the file');

    expect(await attachmentOf(job.attachmentId)).toMatchObject({ status: 'pending' });
    const files = await readdir(join(root, 'whatsapp', await monthOf(job.attachmentId))).catch(
      () => [],
    );
    expect(files.filter((name) => name.startsWith(job.attachmentId))).toEqual([]);
  });

  it('fails the attachment and goes to «Ошибки» when no file storage is configured', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);

    const failure = await fetcher([phone], null)
      .fetch(job, false)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe('no file storage is configured (MEDIA_DIR)');
    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'no file storage is configured',
    });
  });

  it('fails the attachment when its event is no longer stored', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    await db.delete(channelEvents).where(eq(channelEvents.id, job.eventId));

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'the event of the file is no longer stored',
    });
  });

  it('skips an attachment that is gone', async () => {
    await fetcher([]).fetch({ attachmentId: randomUUID(), eventId: randomUUID() }, false);

    expect(lines.at(-1)?.message).toBe('file skipped: no such attachment');
  });
});
