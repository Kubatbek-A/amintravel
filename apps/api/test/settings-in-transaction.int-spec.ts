import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db, type Tx, withTransaction } from '../src/db/client.js';
import { conversations, customers, managers, messages, settings } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SettingsStore } from '../src/settings/settings-store.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/**
 * Settings read inside a transaction go through it (stage 3, part 6; «Переносы из части 3»): a
 * caller that holds a connection of the pool never waits for a second one. With a pool of one
 * connection, a read through the pool would wait until the pool gives up (5 s) and fail.
 */
describe('settings read inside a transaction', () => {
  let pool: pg.Pool;
  let db: Db;
  /** A pool of one connection: whatever a transaction of it reads must go through it. */
  let single: pg.Pool;
  let singleDb: Db;
  let queue: QueueService;
  const created = new Set<string>();
  const managerIds: string[] = [];

  /**
   * An allow-list of `numbers` whose read touches the database the way a stored one does: through
   * the transaction it is given, or through the pool of one connection.
   */
  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        {
          load: async (executor?: Db | Tx) => {
            await (executor ?? singleDb).execute(sql`SELECT 1`);
            return [{ key: 'whatsapp.allowedNumbers', value: numbers }];
          },
        },
        { warn: () => undefined },
      ),
    );

  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-settings-tx-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-10T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const newManager = async () => {
    const [manager] = await db
      .insert(managers)
      .values({
        username: `settings-tx-${randomUUID().slice(0, 13)}`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning();
    managerIds.push(manager!.id);
    return manager!.id;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(() => {
    const url = inject('databaseUrl');
    pool = createPool(loadConfig({ DATABASE_URL: url }), 'amin-test', () => undefined);
    db = createDb(pool);
    single = createPool(
      loadConfig({ DATABASE_URL: url, DATABASE_POOL_MAX: '1' }),
      'amin-test',
      () => undefined,
    );
    singleDb = createDb(single);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  afterEach(async () => {
    const customerIds = [...created];
    if (customerIds.length > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, customerIds))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
      await db.delete(customers).where(inArray(customers.id, customerIds));
    }
    created.clear();
  });

  afterAll(async () => {
    if (managerIds.length > 0) await db.delete(managers).where(inArray(managers.id, managerIds));
    await single.end();
    await pool.end();
  });

  it('reads a stored setting through the transaction it is given, its own write included', async () => {
    const phone = numberOf();
    const service = new SettingsService(new SettingsStore(singleDb, single), {
      warn: () => undefined,
    });

    const read = await withTransaction(single, async (tx) => {
      await tx
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
      const value = await service.current('whatsapp.allowedNumbers', tx);
      // Nothing of this test is kept: the change is undone with the transaction.
      throw Object.assign(new Error('undo'), { value });
    }).catch((error: { value?: unknown }) => error.value);

    expect(read).toEqual([phone]);
  });

  it('queues a reply with a pool of one connection: the allow-list is read in its transaction', async () => {
    const phone = numberOf();
    const { conversationId } = await conversationWith(phone);
    const managerId = await newManager();

    const outcome = await new OutgoingMessages(
      single,
      allowListOf([phone]),
      queue,
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({
      conversationId,
      author: 'manager',
      managerId,
      text: 'Добрый день! Подберу тур.',
    });

    expect(outcome.outcome).toBe('queued');
  });

  it('records an edit with a pool of one connection: the allow-list is read in its transaction', async () => {
    const phone = numberOf();
    const { messageId } = await conversationWith(phone);
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));

    const outcome = await new MessageChanges(singleDb, single, allowListOf([phone])).recordEdit(
      { channel: 'whatsapp', externalId: stored!.externalId! },
      'Здравствуйте! Хочу в Турцию',
      new Date('2026-10-10T08:05:00Z'),
    );

    expect(outcome).toBe('edited');
  });

  it('gives the customer to the manager who replies first; another taking the conversation leaves them so (stage 10, part 57)', async () => {
    const phone = numberOf();
    const first = await conversationWith(phone);
    const writer = await newManager();
    const holder = await newManager();
    const outgoing = new OutgoingMessages(
      pool,
      allowListOf([phone]),
      queue,
      settingsStub({ 'ai.enabled': true }),
    );

    await outgoing.queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId: writer,
      text: 'Добрый день!',
    });
    const holderOf = async () =>
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0]!.managerId;
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await holderOf()).toBe(writer);

    await new ConversationModes(pool).takeOver(first.conversationId, holder);
    await outgoing.queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId: writer,
      text: 'Уточню цену.',
    });
    expect(await holderOf()).toBe(writer);
  });
});
