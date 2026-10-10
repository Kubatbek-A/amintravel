import { randomUUID } from 'node:crypto';
import { ALERT_RESTART_REASONS, AlertsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  channelWatch,
  conversations,
  customers,
  messages,
  RESTART_REASONS,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const MINUTE = 60_000;

/** `GET /api/alerts`: what the watchdog found, for everyone answering customers (part 5). */
describe('the alerts of the channels', () => {
  let app: NestFastifyApplication;
  let bare: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;

  const alerts = async (on = app) => {
    const res = await on.inject({
      method: 'GET',
      url: '/api/alerts',
      headers: { cookie: manager.cookie },
    });
    expect(res.statusCode).toBe(200);
    return AlertsResponseSchema.parse(res.json());
  };
  const watched = (values: Partial<typeof channelWatch.$inferInsert>) =>
    db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: new Date(Date.now() - 10 * MINUTE),
      checkedAt: new Date(),
      ...values,
    });

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        WAHA_URL: 'http://127.0.0.1:9',
        WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
      },
    });
    bare = await createTestApp();
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    await app.close();
    await bare.close();
  });

  it('knows the reasons of a restart the database knows', () => {
    expect([...ALERT_RESTART_REASONS]).toEqual([...RESTART_REASONS]);
  });

  it('needs a session, and no admin role', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/alerts' })).statusCode).toBe(401);
    expect((await alerts()).alerts).toEqual([]);
  });

  it('shows none while WAHA is not configured, whatever is recorded', async () => {
    await watched({ session: 'FAILED' });

    expect((await alerts(bare)).alerts).toEqual([]);
  });

  it('shows none for a session that works', async () => {
    await watched({});

    expect((await alerts()).alerts).toEqual([]);
  });

  it.each([
    ['unavailable', 'waha_unavailable'],
    ['FAILED', 'session_down'],
    ['STOPPED', 'session_down'],
    ['none', 'session_unpaired'],
    ['SCAN_QR_CODE', 'session_unpaired'],
    ['PASSKEY_REQUIRED', 'session_unpaired'],
  ] as const)('tells a session %s as %s, since it was seen so', async (session, kind) => {
    const since = new Date(Date.now() - 5 * MINUTE);
    await watched({ session, sessionSince: since });

    expect((await alerts()).alerts).toEqual([
      { channel: 'whatsapp', kind, since: since.toISOString(), until: null, reason: null },
    ]);
  });

  it('tells a session starting for minutes as down, and not one that has just begun', async () => {
    await watched({ session: 'STARTING', sessionSince: new Date(Date.now() - MINUTE) });
    expect((await alerts()).alerts).toEqual([]);

    await db
      .update(channelWatch)
      .set({ sessionSince: new Date(Date.now() - 5 * MINUTE) })
      .where(eq(channelWatch.channel, 'whatsapp'));
    expect((await alerts()).alerts.map((alert) => alert.kind)).toEqual(['session_down']);
  });

  it('tells a restriction of WhatsApp with its end, and none once it ended', async () => {
    const until = new Date(Date.now() + 60 * MINUTE);
    await watched({ restriction: 'timelock', restrictedUntil: until });
    expect((await alerts()).alerts).toEqual([
      {
        channel: 'whatsapp',
        kind: 'restricted',
        since: null,
        until: until.toISOString(),
        reason: null,
      },
    ]);

    await db
      .update(channelWatch)
      .set({ restrictedUntil: new Date(Date.now() - MINUTE) })
      .where(eq(channelWatch.channel, 'whatsapp'));
    expect((await alerts()).alerts).toEqual([]);
  });

  it('tells a restart of lately with its reason, and not one of an hour ago', async () => {
    const restartedAt = new Date(Date.now() - 2 * MINUTE);
    await watched({ restartedAt, restartReason: 'send_failures' });
    expect((await alerts()).alerts).toEqual([
      {
        channel: 'whatsapp',
        kind: 'restarted',
        since: restartedAt.toISOString(),
        until: null,
        reason: 'send_failures',
      },
    ]);

    await db
      .update(channelWatch)
      .set({ restartedAt: new Date(Date.now() - 60 * MINUTE) })
      .where(eq(channelWatch.channel, 'whatsapp'));
    expect((await alerts()).alerts).toEqual([]);
  });

  it('tells a watchdog that has not looked for minutes', async () => {
    const checkedAt = new Date(Date.now() - 5 * MINUTE);
    await watched({ checkedAt });

    expect((await alerts()).alerts).toEqual([
      {
        channel: 'whatsapp',
        kind: 'watchdog_silent',
        since: checkedAt.toISOString(),
        until: null,
        reason: null,
      },
    ]);
  });

  it('counts the messages held for the channel', async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    try {
      const before = (await alerts()).heldMessages;
      await db.insert(messages).values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Ответ',
        externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        status: 'queued',
        heldAt: new Date(),
        occurredAt: new Date(),
      });

      expect((await alerts()).heldMessages).toBe(before + 1);
    } finally {
      await db.delete(conversations).where(eq(conversations.id, conversation!.id));
      await db.delete(customers).where(eq(customers.id, customer!.id));
    }
  });
});
