import { createHmac, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INSTAGRAM_CLIENT } from '../src/channels/instagram/instagram.providers.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents } from '../src/db/schema.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const APP_SECRET = 'test-app-secret-0123456789abcdef';
const VERIFY_TOKEN = 'verify-token-of-the-test-0123456789';
const ACCOUNT = '17841400000000001';
const LISTED = `5${String(Math.floor(Math.random() * 1e15)).padStart(15, '0')}`;
const STRANGER = `6${String(Math.floor(Math.random() * 1e15)).padStart(15, '0')}`;
const TEXT = 'Секретный текст клиента';
const MID_PREFIX = 'mid_test_instagram_';

const sign = (body: Buffer) =>
  `sha256=${createHmac('sha256', APP_SECRET).update(body).digest('hex')}`;

function delivery(sender: string, mid = `${MID_PREFIX}${randomUUID()}`) {
  return {
    mid,
    body: Buffer.from(
      JSON.stringify({
        object: 'instagram',
        entry: [
          {
            id: ACCOUNT,
            time: Date.now(),
            messaging: [
              {
                sender: { id: sender },
                recipient: { id: ACCOUNT },
                timestamp: Date.now(),
                message: { mid, text: TEXT },
              },
            ],
          },
        ],
      }),
    ),
  };
}

describe('the webhook of Instagram', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;

  const post = (body: Buffer, signature = sign(body)) =>
    app.inject({
      method: 'POST',
      url: '/api/webhooks/instagram',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      payload: body,
    });
  const stored = (mid: string) =>
    db.select().from(channelEvents).where(eq(channelEvents.sourceId, mid));

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        INSTAGRAM_APP_SECRET: APP_SECRET,
        INSTAGRAM_VERIFY_TOKEN: VERIFY_TOKEN,
        INSTAGRAM_ACCESS_TOKEN: 'IGAAtest-access-token-0123456789abcdef',
        INSTAGRAM_ACCOUNT_ID: ACCOUNT,
        INSTAGRAM_ALLOWED_USERNAMES: '@Second.Account',
      },
      logLevel: 'debug',
      logDestination: capture.destination,
      overrides: [
        {
          provide: INSTAGRAM_CLIENT,
          useValue: {
            usernameOf: (igsid: string) =>
              Promise.resolve(igsid === LISTED ? 'second.account' : 'stranger'),
          },
        },
      ],
    });
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    const ids = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${MID_PREFIX}%`))
    ).map((row) => row.id);
    if (ids.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' IN ${ids}`,
      );
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${MID_PREFIX}%`));
    await app.close();
  });

  it('answers the check of the address with the challenge, as plain text, and logs no word', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/webhooks/instagram?hub.mode=subscribe&hub.challenge=1158201444&hub.verify_token=${VERIFY_TOKEN}`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('1158201444');
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(capture.text()).not.toContain(VERIFY_TOKEN);
  });

  it('refuses the check with another word, and has none for WhatsApp', async () => {
    const wrong = await app.inject({
      method: 'GET',
      url: '/api/webhooks/instagram?hub.mode=subscribe&hub.challenge=1&hub.verify_token=wrong-word-0123456789',
    });
    const whatsapp = await app.inject({
      method: 'GET',
      url: `/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=1&hub.verify_token=${VERIFY_TOKEN}`,
    });

    expect(wrong.statusCode).toBe(403);
    expect(wrong.body).not.toContain('wrong-word');
    expect(whatsapp.statusCode).toBe(404);
  });

  it('stores a listed person’s text once with its job, whatever Meta repeats', async () => {
    const { mid, body } = delivery(LISTED);

    expect((await post(body)).statusCode).toBe(200);
    expect((await post(body)).statusCode).toBe(200);

    const rows = await stored(mid);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.channel).toBe('instagram');
    expect(rows[0]?.event).toBe('messages');
    expect(JSON.stringify(rows[0]?.payload)).toContain('second.account');
  });

  it('keeps and logs nothing of a stranger', async () => {
    const { mid, body } = delivery(STRANGER);

    expect((await post(body)).statusCode).toBe(200);
    expect(await stored(mid)).toEqual([]);
    expect(capture.text()).not.toContain(STRANGER);
    expect(capture.text()).not.toContain(TEXT);
  });

  it('refuses a delivery without a valid signature', async () => {
    const { mid, body } = delivery(LISTED);

    expect((await post(body, 'sha256=00')).statusCode).toBe(401);
    expect(await stored(mid)).toEqual([]);
  });
});
