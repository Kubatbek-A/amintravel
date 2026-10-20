import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import {
  BACKUP_WINDOW_UTC,
  expireOldFiles,
  inBackupWindow,
} from '../src/conversations/attachment-retention.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { attachments, conversations, customers, fileRemovals, messages } from '../src/db/schema.js';
import type { FileStorage } from '../src/files/file-storage.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { CleanupService } from '../src/worker/cleanup.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A run of the cleanup outside the window of the nightly backup (20:55–21:30 UTC). */
const NOON = new Date('2026-10-20T06:00:00Z');

/**
 * The days files of messages are kept (`storage.attachmentDays`, stage 6, part 4): what is older
 * goes in batches, the file after its row, the messages stay; 0 keeps everything; the window of the
 * nightly backup is left alone. A database of its own: the retention reads every attachment, so no
 * file of another test may be in it.
 */
describe('the retention of the files of messages', () => {
  const databases: string[] = [];
  let pool: pg.Pool;
  let db: Db;
  let mediaDir: string;
  let storage: LocalFileStorage;
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
  const keeping = (days: number) =>
    ({ current: () => Promise.resolve(days) }) as unknown as SettingsService;
  const cleanup = (days: number, files: FileStorage = storage) =>
    new CleanupService(db, logger, files, keeping(days));

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_retention');
    databases.push(database.name);
    await runMigrations(database.url);
    pool = createPool(loadConfig({ DATABASE_URL: database.url }), 'amin-test', () => undefined);
    db = createDb(pool);
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-retention-'));
    storage = new LocalFileStorage(mediaDir);
  });

  afterEach(async () => {
    await db.delete(conversations);
    await db.delete(customers);
    await db.delete(fileRemovals);
  });

  afterAll(async () => {
    await pool.end();
    await rm(mediaDir, { recursive: true, force: true });
    await Promise.all(databases.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const exists = (key: string) =>
    access(join(mediaDir, key)).then(
      () => true,
      () => false,
    );
  const fileOf = async (key: string) => {
    await mkdir(dirname(join(mediaDir, key)), { recursive: true });
    await writeFile(join(mediaDir, key), 'bytes');
  };
  /** A customer with a conversation whose latest message is `daysAgo` days before `now`. */
  const conversationOf = async (now: Date, daysAgo: number) => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(now.getTime() - daysAgo * DAY_MS),
      })
      .returning({ id: conversations.id });
    return { customerId: customer!.id, conversationId: conversation!.id };
  };
  /** A voice message with its stored file and transcript, `daysAgo` days before `now`. */
  const voiceOf = async (now: Date, daysAgo: number) => {
    const { conversationId } = await conversationOf(now, daysAgo);
    const at = new Date(now.getTime() - daysAgo * DAY_MS);
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        text: 'подпись',
        status: 'received',
        occurredAt: at,
      })
      .returning({ id: messages.id });
    const key = `whatsapp/2026/01/${randomUUID()}`;
    await fileOf(key);
    const [attachment] = await db
      .insert(attachments)
      .values({
        messageId: message!.id,
        position: 0,
        fileName: 'voice.ogg',
        status: 'stored',
        storageKey: key,
        extractStatus: 'done',
        extractedText: 'Хочу в Турцию',
        extractLanguage: 'ru',
        extractedAt: at,
        createdAt: at,
      })
      .returning({ id: attachments.id });
    return { key, attachmentId: attachment!.id, messageId: message!.id };
  };
  const attachmentRow = async (id: string) =>
    (await db.select().from(attachments).where(eq(attachments.id, id)))[0]!;
  const queued = async () =>
    (await db.select({ key: fileRemovals.storageKey }).from(fileRemovals)).map((row) => row.key);

  it('keeps every file while the days are 0', async () => {
    const old = await voiceOf(NOON, 400);

    const result = await cleanup(0).run(NOON);

    expect(result).toMatchObject({ expiredAttachments: 0, expiredAvatars: 0, removedFiles: 0 });
    expect((await attachmentRow(old.attachmentId)).status).toBe('stored');
    expect(await exists(old.key)).toBe(true);
  });

  it('expires only the files older than the days, the file after its row; the messages stay', async () => {
    const old = await voiceOf(NOON, 31);
    const young = await voiceOf(NOON, 29);

    const result = await cleanup(30).run(NOON);

    expect(result).toMatchObject({ expiredAttachments: 1, removedFiles: 1, failedFiles: 0 });
    expect(await attachmentRow(old.attachmentId)).toMatchObject({
      status: 'expired',
      storageKey: null,
      fileName: null,
      extractStatus: null,
      extractedText: null,
      extractLanguage: null,
      extractedAt: null,
    });
    expect(await exists(old.key)).toBe(false);
    expect((await attachmentRow(young.attachmentId)).status).toBe('stored');
    expect(await exists(young.key)).toBe(true);
    const [message] = await db
      .select({ text: messages.text })
      .from(messages)
      .where(eq(messages.id, old.messageId));
    expect(message).toEqual({ text: 'подпись' });
    expect(await queued()).toEqual([]);

    // Again: nothing left to do.
    expect(await cleanup(30).run(NOON)).toMatchObject({ expiredAttachments: 0, removedFiles: 0 });
  });

  it('finishes what a failure left between the row and the file, on the next run', async () => {
    const old = await voiceOf(NOON, 40);
    const failing: FileStorage = {
      put: () => Promise.reject(new Error('not here')),
      read: () => {
        throw new Error('not here');
      },
      remove: () => Promise.reject(new Error('the disk said no')),
    };
    // A file gone already whose key is still queued: the worker stopped between the two.
    await db.insert(fileRemovals).values({ storageKey: 'whatsapp/2026/01/gone-already' });

    const first = await cleanup(30, failing).run(NOON);

    expect(first).toMatchObject({ expiredAttachments: 1, removedFiles: 0, failedFiles: 2 });
    expect((await attachmentRow(old.attachmentId)).status).toBe('expired');
    expect(await exists(old.key)).toBe(true);
    expect((await queued()).sort()).toEqual([old.key, 'whatsapp/2026/01/gone-already'].sort());

    const second = await cleanup(30).run(NOON);

    expect(second).toMatchObject({ expiredAttachments: 0, removedFiles: 2, failedFiles: 0 });
    expect(await exists(old.key)).toBe(false);
    expect(await queued()).toEqual([]);
  });

  it('leaves the files alone while the nightly backup counts and copies them', async () => {
    const night = new Date('2026-10-20T21:00:00Z');
    const old = await voiceOf(night, 40);
    await db.insert(fileRemovals).values({ storageKey: 'whatsapp/2026/01/queued' });

    expect(BACKUP_WINDOW_UTC).toEqual({ from: 20 * 60 + 55, to: 21 * 60 + 30 });
    expect([
      inBackupWindow(new Date('2026-10-20T20:54:59Z')),
      inBackupWindow(new Date('2026-10-20T20:55:00Z')),
      inBackupWindow(new Date('2026-10-20T21:29:59Z')),
      inBackupWindow(new Date('2026-10-20T21:30:00Z')),
    ]).toEqual([false, true, true, false]);
    expect(await cleanup(30).run(night)).toMatchObject({
      expiredAttachments: 0,
      removedFiles: 0,
    });
    expect((await attachmentRow(old.attachmentId)).status).toBe('stored');
    expect(await queued()).toEqual(['whatsapp/2026/01/queued']);

    const after = await cleanup(30).run(new Date('2026-10-20T21:30:00Z'));

    expect(after).toMatchObject({ expiredAttachments: 1, removedFiles: 2 });
  });

  it('removes the profile pictures of the customers without a message in the days, not a picture in use', async () => {
    const quiet = await conversationOf(NOON, 40);
    const active = await conversationOf(NOON, 2);
    const quietKey = `whatsapp/avatars/${quiet.customerId}`;
    const activeKey = `whatsapp/avatars/${active.customerId}`;
    await fileOf(quietKey);
    await fileOf(activeKey);
    await db
      .update(customers)
      .set({ avatarKey: quietKey })
      .where(eq(customers.id, quiet.customerId));
    await db
      .update(customers)
      .set({ avatarKey: activeKey })
      .where(eq(customers.id, active.customerId));
    // A key queued once that the customer's profile wrote again since: the picture is in use.
    await db.insert(fileRemovals).values({ storageKey: activeKey });

    const result = await cleanup(30).run(NOON);

    expect(result).toMatchObject({ expiredAvatars: 1, removedFiles: 1 });
    const rows = await db
      .select({ id: customers.id, avatarKey: customers.avatarKey })
      .from(customers)
      .where(inArray(customers.id, [quiet.customerId, active.customerId]));
    expect(new Map(rows.map((row) => [row.id, row.avatarKey]))).toEqual(
      new Map([
        [quiet.customerId, null],
        [active.customerId, activeKey],
      ]),
    );
    expect(await exists(quietKey)).toBe(false);
    expect(await exists(activeKey)).toBe(true);
    expect(await queued()).toEqual([]);
  });

  it('goes in batches, oldest first, and stops at the most batches of a run', async () => {
    const files: Awaited<ReturnType<typeof voiceOf>>[] = [];
    for (let day = 0; day < 5; day += 1) files.push(await voiceOf(NOON, 100 - day));

    const done = await expireOldFiles(db, NOON, 30, { batch: 2, maxBatches: 2 });

    expect(done).toEqual({ attachments: 4, avatars: 0 });
    const statuses = await Promise.all(
      files.map(async (file) => (await attachmentRow(file.attachmentId)).status),
    );
    expect(statuses).toEqual(['expired', 'expired', 'expired', 'expired', 'stored']);
    expect((await queued()).length).toBe(4);
    expect(await expireOldFiles(db, NOON, 0)).toEqual({ attachments: 0, avatars: 0 });
  });
});
