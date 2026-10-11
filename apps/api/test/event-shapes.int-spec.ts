import { createHmac, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ShapeCommand,
  SHAPES_PATH,
  shapeRequest,
} from '../src/channels/whatsapp/event-shapes-command.js';
import type { ShapeReport } from '../src/channels/whatsapp/event-shapes.js';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings } from '../src/db/schema.js';
import { createTestApp } from './support/create-test-app.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9964${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const LISTED = numberOf();
const OTHER = numberOf();
const TEXT = 'Паспорт серии AN, Иван Петров';
const SOURCE_PREFIX = 'evt_test_shapes_';

/** A message event of a chat, as WAHA sends it. */
function wahaEvent(chat: string) {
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
  };
}

describe('the capture of the shapes of the webhooks (the check on the live number)', () => {
  let app: NestFastifyApplication;
  let db: Db;

  const signed = (body: Buffer) => ({
    'content-type': 'application/json',
    'x-webhook-hmac': createHmac('sha512', KEY).update(body).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
  });
  const deliver = (body: string) =>
    app.inject({
      method: 'POST',
      url: '/api/webhooks/whatsapp',
      headers: signed(Buffer.from(body)),
      payload: Buffer.from(body),
    });
  const command = (
    what: ShapeCommand,
    options: { remoteAddress?: string; key?: string; at?: number } = {},
  ) => {
    const { body, headers } = shapeRequest(what, new Secret(options.key ?? KEY), options.at);
    return app.inject({
      method: 'POST',
      url: SHAPES_PATH,
      headers,
      payload: body,
      ...(options.remoteAddress === undefined ? {} : { remoteAddress: options.remoteAddress }),
    });
  };
  const report = async () => {
    const res = await command({ command: 'show' });
    expect(res.statusCode).toBe(200);
    return res.json<ShapeReport>();
  };

  beforeAll(async () => {
    app = await createTestApp({ env: { WAHA_WEBHOOK_HMAC_KEY: KEY } });
    db = app.get<Db>(DATABASE);
    // Stored before the application reads its settings for the first time.
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [LISTED] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [LISTED] } });
  });

  afterAll(async () => {
    await command({ command: 'off' });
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
    await app.close();
  });

  it('keeps nothing while it is off, which it is from the start', async () => {
    expect((await deliver(JSON.stringify(wahaEvent(`${LISTED}@c.us`)))).statusCode).toBe(200);

    expect(await report()).toEqual({ capturing: false, secondsLeft: 0, overflow: 0, shapes: [] });
  });

  it('keeps the shape of every signed webhook while on, and never a number or a text', async () => {
    const on = await command({ command: 'on', minutes: 5 });
    expect(on.statusCode).toBe(200);
    expect(on.json()).toMatchObject({ capturing: true, secondsLeft: 300, shapes: [] });

    for (const chat of [`${LISTED}@c.us`, `${OTHER}@c.us`]) {
      expect((await deliver(JSON.stringify(wahaEvent(chat)))).statusCode).toBe(200);
    }
    expect((await deliver('{"id": ')).statusCode).toBe(200);

    const { shapes } = await report();
    expect(shapes.map(({ event, outcome, reason }) => [event, outcome, reason ?? null])).toEqual([
      ['message.any', 'admitted', null],
      ['message.any', 'dropped', 'not-listed'],
      ['other', 'dropped', 'malformed'],
    ]);
    expect(shapes.map((kept) => kept.count)).toEqual([1, 1, 1]);
    expect(shapes[0]!.shape).toMatchObject({
      event: 'message.any',
      me: { id: '999999999999@c.us', pushName: 'string' },
      payload: { from: '999999999999@c.us', fromMe: false, body: 'string' },
    });
    expect(shapes[2]!.shape).toBe('not-json');
    const text = JSON.stringify(shapes.map((kept) => kept.shape));
    expect(text).not.toMatch(/[0-8]/);
    for (const secret of [LISTED, OTHER, TEXT, 'Owner']) expect(text).not.toContain(secret);
  });

  it('forgets every shape when switched off', async () => {
    const off = await command({ command: 'off' });

    expect(off.statusCode).toBe(200);
    expect(off.json()).toEqual({ capturing: false, secondsLeft: 0, overflow: 0, shapes: [] });
  });

  it('takes a command only from inside its own machine, signed with the webhook key, and fresh', async () => {
    const on = { command: 'on', minutes: 5 } as const;

    const outside = await command(on, { remoteAddress: '172.18.0.5' });
    const wrongKey = await command(on, { key: 'another-key-0123456789abcdef01234567' });
    const stale = await command(on, { at: Date.now() - 2 * 60_000 });
    const tooLong = Buffer.from(JSON.stringify({ command: 'on', minutes: 600, at: Date.now() }));
    const unknown = await app.inject({
      method: 'POST',
      url: SHAPES_PATH,
      headers: signed(tooLong),
      payload: tooLong,
    });

    expect([outside, wrongKey, stale, unknown].map((res) => res.statusCode)).toEqual([
      404, 401, 401, 400,
    ]);

    expect((await report()).capturing).toBe(false);
  });
});
