import { createHmac, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DroppedChannelEvents } from '../src/channels/dropped-channel-events.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings, whatsappContacts } from '../src/db/schema.js';
import { BODY_LIMIT_BYTES } from '../src/http/create-http-app.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const LISTED = numberOf();
const OTHER = numberOf();
/** The LID WAHA gave for LISTED (the worker stored it: whatsapp.contacts). */
const LISTED_LID = String(Math.floor(Math.random() * 1e14)).padStart(15, '7');
const TEXT = 'Секретный текст клиента';
const SOURCE_PREFIX = 'evt_test_webhook_';

const sign = (body: Buffer, key = KEY) => createHmac('sha512', key).update(body).digest('hex');

/** A WAHA event of a chat, as the gateway sends it. */
function wahaEvent(chat: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `${SOURCE_PREFIX}${randomUUID()}`,
    timestamp: Date.now(),
    session: 'default',
    engine: 'GOWS',
    event: 'message.any',
    payload: {
      id: `false_${chat}_3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
      timestamp: Math.floor(Date.now() / 1000),
      from: chat,
      to: '996700000001@c.us',
      fromMe: false,
      body: TEXT,
      hasMedia: false,
    },
    me: { id: '996700000001@c.us', pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
    ...overrides,
  };
}

describe('the webhook of a channel', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;

  const post = (body: Buffer, headers: Record<string, string> = {}, channel = 'whatsapp') =>
    app.inject({
      method: 'POST',
      url: `/api/webhooks/${channel}`,
      headers: {
        'content-type': 'application/json',
        'x-webhook-hmac': sign(body),
        'x-webhook-hmac-algorithm': 'sha512',
        ...headers,
      },
      payload: body,
    });
  const deliver = (event: unknown, headers: Record<string, string> = {}) =>
    post(Buffer.from(JSON.stringify(event)), headers);
  const storedEvents = (sourceId: string) =>
    db.select().from(channelEvents).where(eq(channelEvents.sourceId, sourceId));
  const allJobs = async () =>
    (
      await db.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'webhook.process'`,
      )
    ).rows[0]!.count;
  const jobsOf = async (eventId: string) =>
    (
      await db.execute<{ data: unknown }>(
        sql`SELECT data FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows;

  beforeAll(async () => {
    app = await createTestApp({
      env: { WAHA_WEBHOOK_HMAC_KEY: KEY },
      logLevel: 'debug',
      logDestination: capture.destination,
    });
    db = app.get<Db>(DATABASE);
    // Stored before the application reads its settings for the first time.
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [LISTED] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [LISTED] } });
    await db.insert(whatsappContacts).values({ number: LISTED, lid: LISTED_LID });
  });

  afterAll(async () => {
    const ids = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (ids.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' IN ${ids}`,
      );
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, LISTED));
    await app.close();
  });

  it('stores an event of a listed chat with its job, without the account and the gateway', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);

    const res = await deliver(event);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    const [stored] = await storedEvents(event.id);
    expect(stored).toMatchObject({ channel: 'whatsapp', event: 'message.any', processedAt: null });
    expect(stored!.payload).toEqual({
      id: event.id,
      timestamp: event.timestamp,
      session: 'default',
      engine: 'GOWS',
      event: 'message.any',
      payload: event.payload,
    });
    expect(await jobsOf(stored!.id)).toEqual([{ data: { eventId: stored!.id } }]);
  });

  it('stores an event delivered twice once, with one job', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);

    const responses = await Promise.all([deliver(event), deliver(event), deliver(event)]);

    expect(responses.map((res) => res.statusCode)).toEqual([200, 200, 200]);
    const stored = await storedEvents(event.id);
    expect(stored).toHaveLength(1);
    expect(await jobsOf(stored[0]!.id)).toHaveLength(1);
  });

  it.each([
    ['a number the allow-list does not have', `${OTHER}@c.us`, 'not-listed'],
    ['a group with a listed member', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a LID', `${LISTED}@lid`, 'unknown-lid'],
  ])('keeps nothing of %s and answers like for any other', async (_name, chat, reason) => {
    const dropped = app.get(DroppedChannelEvents);
    dropped.flush();
    const event = wahaEvent(chat, {
      payload: { ...wahaEvent(chat).payload, participant: `${LISTED}@c.us` },
    });
    const logged = capture.text().length;
    const jobsBefore = await allJobs();

    const res = await deliver(event);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(await storedEvents(event.id)).toEqual([]);
    expect(await allJobs()).toBe(jobsBefore);
    dropped.flush();
    const lines = capture.entries().filter((entry) => entry['msg'] === 'channel events dropped');
    expect(lines.at(-1)).toMatchObject({
      dropped: { [`whatsapp message.any ${reason}`]: 1 },
      total: 1,
    });
    const written = capture.text().slice(logged);
    for (const secret of [LISTED, OTHER, TEXT, event.id, '120363012345678901']) {
      expect(written).not.toContain(secret);
    }
    // Nothing but the count: not even a line of the request (when it came, how large it was).
    const newLines = written.split('\n').filter((line) => line.trim() !== '');
    expect(newLines.map((line) => (JSON.parse(line) as { msg?: unknown }).msg)).toEqual([
      'channel events dropped',
    ]);
  });

  it('stores the message of a chat by the LID WAHA gave for a listed number', async () => {
    const event = wahaEvent(`${LISTED_LID}@lid`);

    expect((await deliver(event)).statusCode).toBe(200);

    expect(await storedEvents(event.id)).toHaveLength(1);
  });

  it('stores the reactions of a listed chat and the status of the session', async () => {
    const chat = `${LISTED}@c.us`;
    const reaction = wahaEvent(chat, {
      event: 'message.reaction',
      payload: {
        ...wahaEvent(chat).payload,
        reaction: { text: '👍', messageId: `true_${chat}_3EB0AA` },
      },
    });
    const status = wahaEvent(chat, {
      event: 'session.status',
      payload: { name: 'default', status: 'WORKING', statuses: [] },
    });

    for (const event of [reaction, status]) {
      expect((await deliver(event)).statusCode).toBe(200);
      expect(await storedEvents(event.id)).toHaveLength(1);
    }
  });

  it('keeps nothing of a signed delivery played back a week later', async () => {
    const event = wahaEvent(`${LISTED}@c.us`, { timestamp: Date.now() - 8 * 24 * 60 * 60 * 1000 });

    expect((await deliver(event)).statusCode).toBe(200);

    expect(await storedEvents(event.id)).toEqual([]);
  });

  it('drops the receipts, edits, deletions and reactions of a chat the allow-list does not have', async () => {
    const chat = `${OTHER}@c.us`;
    const base = wahaEvent(chat);
    const events = [
      wahaEvent(chat, { event: 'message.ack', payload: { ...base.payload, ack: 3 } }),
      wahaEvent(chat, { event: 'message.edited', payload: { ...base.payload, body: 'new' } }),
      wahaEvent(chat, {
        event: 'message.revoked',
        payload: { after: base.payload, before: null, revokedMessageId: '3EB0' },
      }),
      wahaEvent(chat, { event: 'message.reaction', payload: base.payload }),
    ];

    const jobsBefore = await allJobs();

    for (const event of events) {
      expect((await deliver(event)).statusCode).toBe(200);
      expect(await storedEvents(event.id)).toEqual([]);
    }
    expect(await allJobs()).toBe(jobsBefore);
  });

  it('refuses a delivery without a valid signature, and keeps nothing of it', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);
    const body = Buffer.from(JSON.stringify(event));

    const unsigned = await post(body, { 'x-webhook-hmac': '' });
    const forged = await post(body, {
      'x-webhook-hmac': sign(body, 'another-key-0123456789abcdef0'),
    });

    for (const res of [unsigned, forged]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ statusCode: 401, message: 'Invalid signature' });
    }
    expect(await storedEvents(event.id)).toEqual([]);
  });

  it('checks the signature over the bytes that came, before reading them as JSON', async () => {
    const signedGarbage = await post(Buffer.from('{"id": not json'));
    const unsignedGarbage = await post(Buffer.from('{"id": not json'), {
      'x-webhook-hmac': 'ab'.repeat(64),
    });

    expect(signedGarbage.statusCode).toBe(200);
    expect(unsignedGarbage.statusCode).toBe(401);
  });

  it('takes a webhook whatever origin it names: the signature protects it', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);

    const res = await deliver(event, { origin: 'https://elsewhere.example' });

    expect(res.statusCode).toBe(200);
    expect(await storedEvents(event.id)).toHaveLength(1);
  });

  it('answers 404 for a channel it does not have', async () => {
    const res = await post(Buffer.from(JSON.stringify(wahaEvent(`${LISTED}@c.us`))), {}, 'sms');

    expect(res.statusCode).toBe(404);
  });

  it('refuses a body over the limit, and one that is not JSON', async () => {
    const big = Buffer.alloc(BODY_LIMIT_BYTES + 1, 0x20);

    expect((await post(big)).statusCode).toBe(413);
    expect(
      (await post(Buffer.from('<a/>'), { 'content-type': 'application/xml' })).statusCode,
    ).toBe(415);
    // Fastify reads plain text itself; the signature is then over no bytes of ours, and fails.
    expect((await post(Buffer.from('text'), { 'content-type': 'text/plain' })).statusCode).toBe(
      401,
    );
  });
});
