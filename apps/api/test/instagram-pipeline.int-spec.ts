import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { InstagramGateway } from '../src/channels/instagram/instagram-gateway.js';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsReader } from '../src/conversations/conversations-reader.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

const ACCOUNT = '17841400000000002';
const PERSON = `7${String(Math.floor(Math.random() * 1e15)).padStart(15, '0')}`;
const SOURCE_PREFIX = 'test-instagram-pipeline-';
const REPLY = 'Здравствуйте! Подберу тур: куда и на сколько ночей?';

describe('an Instagram conversation, from the webhook’s event to the reply', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  const sent: string[] = [];
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
  const gateway = new InstagramGateway({
    sendText: (igsid, text) => {
      sent.push(`${igsid} ${text}`);
      return Promise.resolve();
    },
    sendImage: () => Promise.resolve(),
    senderAction: () => Promise.resolve(),
  });
  const settings = new SettingsService(
    { load: () => Promise.resolve([]) },
    { warn: () => undefined },
  );
  const policyOf = (usernames: string) =>
    new ContactPolicy(
      settings,
      loadConfig({
        DATABASE_URL: inject('databaseUrl'),
        INSTAGRAM_APP_SECRET: 'test-app-secret-0123456789abcdef',
        INSTAGRAM_VERIFY_TOKEN: 'verify-token-of-the-test-0123456789',
        INSTAGRAM_ACCESS_TOKEN: 'IGAAtest-access-token-0123456789abcdef',
        INSTAGRAM_ACCOUNT_ID: ACCOUNT,
        INSTAGRAM_ALLOWED_USERNAMES: usernames,
      }),
    );
  const policy = () => policyOf('second.account');

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  afterAll(async () => {
    const created = (
      await db
        .select({ customerId: customerIdentities.customerId })
        .from(customerIdentities)
        .where(eq(customerIdentities.externalId, PERSON))
    ).map((row) => row.customerId);
    if (created.length > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, created))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await pool.end();
  });

  it('stores the text, shows the conversation as one a reply can go to, and sends the reply to the IGSID', async () => {
    const mid = `${SOURCE_PREFIX}${randomUUID()}`;
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'instagram',
        sourceId: mid,
        event: 'messages',
        payload: {
          object: 'instagram',
          entry: [
            {
              id: ACCOUNT,
              messaging: [
                {
                  sender: { id: PERSON },
                  recipient: { id: ACCOUNT },
                  timestamp: Date.now(),
                  message: { mid, text: 'Хочу тур в Анталью' },
                  aminUsername: 'second.account',
                },
              ],
            },
          ],
        },
      })
      .returning({ id: channelEvents.id });
    const processor = new ChannelEventProcessor(
      db,
      [gateway],
      new ConversationsStore(pool, policy()),
      new MessageChanges(db, pool, policy()),
      queue,
      settings,
      logger,
    );
    await processor.process(event!.id);

    const [stored] = await db.select().from(messages).where(eq(messages.externalId, mid));
    expect(stored?.channel).toBe('instagram');
    expect(stored?.text).toBe('Хочу тур в Анталью');
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, stored!.conversationId));
    expect(conversation?.mode).toBe('ai');
    const identities = await db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, conversation!.customerId));
    expect(identities).toEqual(
      expect.arrayContaining([
        { kind: 'instagram', externalId: PERSON },
        { kind: 'instagram_username', externalId: 'second.account' },
      ]),
    );

    const list = await new ConversationsReader(db, policy()).list('open', randomUUID());
    const summary = list.conversations.find((item) => item.id === conversation!.id);
    expect(summary).toMatchObject({ channel: 'instagram', listed: true });
    const unlisted = await new ConversationsReader(db, policyOf('someone.else')).list(
      'open',
      randomUUID(),
    );
    expect(unlisted.conversations.find((item) => item.id === conversation!.id)?.listed).toBe(false);

    const queued = await new OutgoingMessages(
      pool,
      policy(),
      queue,
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({ conversationId: conversation!.id, author: 'ai', text: REPLY });
    if (queued.outcome !== 'queued') throw new Error(queued.outcome);
    const pace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
    await new MessageSender(db, pool, [gateway], policy(), queue, pace, logger).send(
      queued.messageId,
      false,
    );

    const [reply] = await db.select().from(messages).where(eq(messages.id, queued.messageId));
    expect(reply?.status).toBe('sent');
    expect(reply?.externalId).toMatch(/^ig-/);
    expect(sent).toEqual([`${PERSON} ${REPLY}`]);
  });
});
