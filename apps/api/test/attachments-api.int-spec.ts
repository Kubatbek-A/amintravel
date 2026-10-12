import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { downloadName, servedAs } from '../src/conversations/attachments.controller.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { attachments, conversations, customers, messages } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

/** `GET /api/attachments/:id`: the files of messages for the «Диалоги» section (part 6). */
describe('the files of messages', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let mediaDir: string;
  let messageId: string;
  const created: string[] = [];
  /** The place of the next file among the message's files. */
  let position = 0;

  /** An attachment of the message; `bytes` — its file, stored under its key. */
  const attachment = async (values: Partial<typeof attachments.$inferInsert>, bytes?: Buffer) => {
    const [row] = await db
      .insert(attachments)
      .values({ messageId, position: (position += 1), ...values })
      .returning();
    if (bytes !== undefined && row!.storageKey !== null) {
      const path = join(mediaDir, row!.storageKey);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    }
    return row!.id;
  };
  const stored = (mimeType: string | null, fileName: string | null = null) => ({
    mimeType,
    fileName,
    status: 'stored' as const,
    storageKey: `whatsapp/2026/10/${randomUUID()}`,
  });
  const get = (id: string, cookie = manager.cookie) =>
    app.inject({ method: 'GET', url: `/api/attachments/${id}`, headers: { cookie } });

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-attachments-'));
    app = await createTestApp({ env: { MEDIA_DIR: mediaDir } });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    const [customer] = await db.insert(customers).values({ phone: numberOf() }).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(),
      })
      .returning();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'image',
        text: null,
        externalId: `test-attachments-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date(),
      })
      .returning();
    messageId = message!.id;
  });

  afterAll(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('serves a stored image in place, as its type, never sniffed nor run', async () => {
    const id = await attachment(stored('image/jpeg'), JPEG);

    const res = await get(id);

    expect(res.statusCode).toBe(200);
    expect(res.rawPayload).toEqual(JPEG);
    expect(res.headers).toMatchObject({
      'content-type': 'image/jpeg',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    });
  });

  it('offers any other file as a download under its own name, and a type off the lists as bytes', async () => {
    const voice = await attachment(stored('audio/ogg; codecs=opus', 'voice.ogg'), JPEG);
    const drawing = await attachment(stored('image/svg+xml', 'план "тура".svg'), JPEG);

    const played = await get(voice);
    expect(played.headers).toMatchObject({
      'content-type': 'audio/ogg',
      'content-disposition': `attachment; filename="voice.ogg"; filename*=UTF-8''voice.ogg`,
    });
    const downloaded = await get(drawing);
    expect(downloaded.statusCode).toBe(200);
    expect(downloaded.headers).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="____ ____.svg"; filename*=UTF-8''${encodeURIComponent('план тура.svg')}`,
    });
  });

  it('answers 404 for a file not stored, not there or gone from the storage', async () => {
    const pending = await attachment({ mimeType: 'image/jpeg' });
    const gone = await attachment(stored('image/jpeg'));

    expect((await get(pending)).statusCode).toBe(404);
    expect((await get(gone)).statusCode).toBe(404);
    expect((await get(randomUUID())).statusCode).toBe(404);
    expect((await get('not-an-id')).statusCode).toBe(400);
  });

  it('needs a session, and no admin role', async () => {
    const id = await attachment(stored('image/png'), JPEG);

    expect((await app.inject({ method: 'GET', url: `/api/attachments/${id}` })).statusCode).toBe(
      401,
    );
    expect((await get(id)).statusCode).toBe(200);
  });

  it('chooses the type from its lists and cleans the name of a download', () => {
    expect(servedAs('IMAGE/PNG')).toEqual({ type: 'image/png', inline: true });
    expect(servedAs('application/pdf')).toEqual({ type: 'application/pdf', inline: false });
    expect(servedAs('text/html')).toEqual({ type: 'application/octet-stream', inline: false });
    expect(servedAs(null)).toEqual({ type: 'application/octet-stream', inline: false });
    expect(downloadName('../../etc/passwd', 'x')).toBe('....etcpasswd');
    expect(downloadName('  \u0000‮ ', 'abc')).toBe('file-abc');
  });
});
