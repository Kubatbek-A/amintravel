import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  ConversationsStore,
  type InboundMessage,
  type InboundOutcome,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this run: tests of other files never list it. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e15)).padStart(15, '1');

describe('the conversations store', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers the tests created: their conversations, messages and identities go with them. */
  const created = new Set<string>();

  /** A store whose allow-list has exactly `numbers`. */
  const storeListing = (numbers: string[]) =>
    new ConversationsStore(
      pool,
      new ContactAllowList(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const record = async (store: ConversationsStore, message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome !== 'refused') created.add(outcome.customerId);
    return outcome;
  };
  const fromNumber = (phone: string, overrides: Partial<InboundMessage> = {}): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-store-${crypto.randomUUID()}`,
    type: 'text',
    text: 'Здравствуйте, нужен тур в Анталью',
    occurredAt: new Date('2026-10-09T08:00:00Z'),
    ...overrides,
  });
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('refuses a contact the allow-list does not have, and writes nothing', async () => {
    const listed = numberOf();
    const other = numberOf();
    const message = fromNumber(other, {
      identities: [
        { kind: 'phone', externalId: other },
        { kind: 'lid', externalId: lidOf() },
      ],
      attachments: [{ mimeType: 'image/jpeg' }],
    });

    expect(await record(storeListing([listed]), message)).toEqual({ outcome: 'refused' });
    expect(await record(storeListing([]), fromNumber(listed))).toEqual({ outcome: 'refused' });

    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId).concat(listed),
          ),
        ),
    ).toEqual([]);
    expect(
      await db.select().from(messages).where(eq(messages.externalId, message.externalId)),
    ).toEqual([]);
    expect(
      await db
        .select({ id: customers.id })
        .from(customers)
        .where(inArray(customers.phone, [other, listed])),
    ).toEqual([]);
  });

  it('stores the first message of a new contact with the customer, both identities and a conversation for the AI', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const message = fromNumber(phone, {
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'lid', externalId: lid },
      ],
      name: 'Айгерим',
    });

    const outcome = stored(await record(storeListing([phone]), message));

    expect(outcome.outcome).toBe('created');
    expect(
      (await db.select().from(customers).where(eq(customers.id, outcome.customerId)))[0],
    ).toMatchObject({ phone, name: 'Айгерим' });
    const identities = await db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, outcome.customerId))
      .orderBy(asc(customerIdentities.kind));
    expect(identities).toEqual([
      { kind: 'lid', externalId: lid },
      { kind: 'phone', externalId: phone },
    ]);
    expect(await conversationOf(outcome.conversationId)).toMatchObject({
      customerId: outcome.customerId,
      channel: 'whatsapp',
      mode: 'ai',
      status: 'open',
      preexisting: false,
      lastMessageAt: message.occurredAt,
      lastCustomerMessageAt: message.occurredAt,
      unreadCount: 1,
    });
    expect(
      (await db.select().from(messages).where(eq(messages.id, outcome.messageId)))[0],
    ).toMatchObject({
      conversationId: outcome.conversationId,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: message.text,
      externalId: message.externalId,
      status: 'received',
      occurredAt: message.occurredAt,
    });
  });

  it('stores a message delivered twice once', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const message = fromNumber(phone, { attachments: [{ mimeType: 'image/jpeg' }] });

    const first = stored(await record(store, message));
    const again = stored(await record(store, message));

    expect(again).toEqual({ ...first, outcome: 'duplicate' });
    expect((await conversationOf(first.conversationId)).unreadCount).toBe(1);
    expect(
      await db
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.externalId, message.externalId)),
    ).toHaveLength(1);
    expect(
      await db.select().from(attachments).where(eq(attachments.messageId, first.messageId)),
    ).toHaveLength(1);
  });

  it('finds the customer by any identity it knows, and adds the one that is new', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const store = storeListing([phone]);

    const first = stored(await record(store, fromNumber(phone)));
    const second = stored(
      await record(
        store,
        fromNumber(phone, {
          identities: [
            { kind: 'lid', externalId: lid },
            { kind: 'phone', externalId: phone },
          ],
        }),
      ),
    );

    expect(second).toMatchObject({
      outcome: 'created',
      customerId: first.customerId,
      conversationId: first.conversationId,
    });
    expect(
      await db
        .select({ kind: customerIdentities.kind })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, first.customerId))
        .orderBy(asc(customerIdentities.kind)),
    ).toEqual([{ kind: 'lid' }, { kind: 'phone' }]);
    expect((await conversationOf(first.conversationId)).unreadCount).toBe(2);
  });

  it('names the other customer a LID of the message is known for, and keeps to the first', async () => {
    const [phone, other] = [numberOf(), numberOf()];
    const lid = lidOf();
    const store = storeListing([phone, other]);
    const first = stored(await record(store, fromNumber(phone)));
    const second = stored(
      await record(
        store,
        fromNumber(other, {
          identities: [
            { kind: 'phone', externalId: other },
            { kind: 'lid', externalId: lid },
          ],
        }),
      ),
    );

    // WhatsApp names the number of one customer and the LID of another.
    const third = stored(
      await record(
        store,
        fromNumber(phone, {
          identities: [
            { kind: 'phone', externalId: phone },
            { kind: 'lid', externalId: lid },
          ],
        }),
      ),
    );

    expect(third).toMatchObject({
      outcome: 'created',
      customerId: first.customerId,
      otherCustomers: [second.customerId],
    });
    expect(first.otherCustomers).toBeUndefined();
  });

  it('keeps the name the customer has, and gives one to a customer who had none', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);

    const first = stored(await record(store, fromNumber(phone)));
    await record(store, fromNumber(phone, { name: 'Бакыт' }));
    await record(store, fromNumber(phone, { name: 'Бакыт Т.' }));

    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0],
    ).toMatchObject({ name: 'Бакыт', phone });
  });

  it('fills in the name of its own customer only, never of another one', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const [bystander] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.add(bystander!.id);

    const first = stored(await record(store, fromNumber(phone)));
    await record(store, fromNumber(phone, { name: 'Бакыт' }));

    expect(
      (await db.select().from(customers).where(eq(customers.id, bystander!.id)))[0],
    ).toMatchObject({ name: null, phone: null });
    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0],
    ).toMatchObject({ name: 'Бакыт', phone });
  });

  it("throws an error without the customer's number or text when the database refuses", async () => {
    const phone = numberOf();
    const message = fromNumber(phone, {
      name: 'Бакыт',
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'phone', externalId: `+${phone}` },
      ],
    });

    const error = await storeListing([phone])
      .recordInbound(message)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      'could not store a message: database error 23514 (customer_identities_phone_check)',
    );
    expect(`${(error as Error).message}\n${(error as Error).stack}`).not.toContain(phone);
    expect((error as Error).stack).not.toContain(message.text!);
  });

  it('starts the conversation of a preexisting contact with a manager, and leaves an existing one as it is', async () => {
    const preexisting = numberOf();
    const fresh = numberOf();
    const store = storeListing([preexisting, fresh]);

    const old = stored(await record(store, fromNumber(preexisting, { preexisting: true })));
    const now = stored(await record(store, fromNumber(fresh)));
    await record(store, fromNumber(fresh, { preexisting: true }));

    expect(await conversationOf(old.conversationId)).toMatchObject({
      mode: 'human',
      preexisting: true,
    });
    expect(await conversationOf(now.conversationId)).toMatchObject({
      mode: 'ai',
      preexisting: false,
    });
  });

  it('opens a closed conversation again, and moves its times forward only', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const later = new Date('2026-10-09T09:00:00Z');
    const earlier = new Date('2026-10-09T07:00:00Z');

    const first = stored(await record(store, fromNumber(phone, { occurredAt: later })));
    await db
      .update(conversations)
      .set({ status: 'closed', unreadCount: 0 })
      .where(eq(conversations.id, first.conversationId));
    // Delivered late: written before the message already stored.
    await record(store, fromNumber(phone, { occurredAt: earlier }));

    expect(await conversationOf(first.conversationId)).toMatchObject({
      status: 'open',
      lastMessageAt: later,
      lastCustomerMessageAt: later,
      unreadCount: 1,
    });
  });

  it('records the files of a message in their order, waiting to be fetched', async () => {
    const phone = numberOf();

    const outcome = stored(
      await record(
        storeListing([phone]),
        fromNumber(phone, {
          type: 'image',
          text: 'Вот этот отель',
          attachments: [
            { mimeType: 'image/jpeg', size: 120_000 },
            { mimeType: 'audio/ogg; codecs=opus', duration: 7, fileName: 'voice.ogg' },
          ],
        }),
      ),
    );

    expect(
      await db
        .select({
          position: attachments.position,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
          size: attachments.size,
          duration: attachments.duration,
          status: attachments.status,
          storageKey: attachments.storageKey,
        })
        .from(attachments)
        .where(eq(attachments.messageId, outcome.messageId))
        .orderBy(asc(attachments.position)),
    ).toEqual([
      {
        position: 0,
        mimeType: 'image/jpeg',
        fileName: null,
        size: 120_000,
        duration: null,
        status: 'pending',
        storageKey: null,
      },
      {
        position: 1,
        mimeType: 'audio/ogg; codecs=opus',
        fileName: 'voice.ogg',
        size: null,
        duration: 7,
        status: 'pending',
        storageKey: null,
      },
    ]);
  });

  it('makes one customer and one conversation of two first messages that arrive at once', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const store = storeListing([phone]);
    const both = [
      { kind: 'phone', externalId: phone },
      { kind: 'lid', externalId: lid },
    ] as const;

    const [one, two] = await Promise.all([
      record(store, fromNumber(phone, { identities: both })),
      record(store, fromNumber(phone, { identities: [both[1], both[0]] })),
    ]);

    expect(stored(two).customerId).toBe(stored(one).customerId);
    expect(stored(two).conversationId).toBe(stored(one).conversationId);
    expect(
      await db
        .select({ id: customerIdentities.id })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.channel, 'whatsapp'),
            inArray(customerIdentities.externalId, [phone, lid]),
          ),
        ),
    ).toHaveLength(2);
    expect((await conversationOf(stored(one).conversationId)).unreadCount).toBe(2);
  });

  describe('in the application', () => {
    let app: NestFastifyApplication;
    const listed = numberOf();

    beforeAll(async () => {
      // Stored before the application reads its settings for the first time.
      await db.insert(settings).values({ key: 'whatsapp.allowedNumbers', value: [listed] });
      app = await createTestApp();
    });

    afterAll(async () => {
      await app.close();
      await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    });

    it('reads the allow-list from the settings', async () => {
      const store = app.get(ConversationsStore);

      expect((await record(store, fromNumber(listed))).outcome).toBe('created');
      expect(await record(store, fromNumber(numberOf()))).toEqual({ outcome: 'refused' });
    });
  });
});
