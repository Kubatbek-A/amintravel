import {
  ApiErrorSchema,
  CustomerCreateResponseSchema,
  CustomersResponseSchema,
  type CustomerListItem,
} from '@amin/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import {
  conversations,
  customerChanges,
  customerIdentities,
  customers,
  customerTags,
  deals,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';

/** A number of this file: no other test writes it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/**
 * Customers by hand (stage 10, part 46; task 3, items 1–3 and 10): `POST /customers`, the list of
 * the «Клиенты» section, and the customer's later message finding the customer a manager added.
 */
describe('customers by hand', () => {
  let world: DealWorld;

  const add = (body: object, as?: SignedInManager | null) =>
    world.call('POST', '/customers', { body, as });
  const added = async (body: object) => {
    const response = await add(body);
    expect(response.statusCode).toBe(201);
    return CustomerCreateResponseSchema.parse(response.json());
  };
  const list = async (query = '') => {
    const response = await world.call('GET', `/customers${query}`);
    expect(response.statusCode).toBe(200);
    return CustomersResponseSchema.parse(response.json());
  };
  const idsOf = (items: readonly CustomerListItem[]) => items.map((item) => item.customer.id);

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  describe('POST /customers', () => {
    it('adds a customer with the number and the username in the stored form', async () => {
      const phone = numberOf();
      const body = await added({
        name: 'Айгуль Касымова',
        phone: `+${phone.slice(0, 3)} (${phone.slice(3, 6)}) ${phone.slice(6)}`,
        instagram: '@Aigul.Travel',
        source: 'call',
        sourceNote: 'Позвонила по рекламе',
        tags: ['VIP', 'семья'],
      });
      expect(body.created).toBe(true);
      expect(body.matchedBy).toBeNull();
      expect(body.customer).toMatchObject({
        customer: { manualName: 'Айгуль Касымова', phone, erasedAt: null },
        instagram: 'aigul.travel',
        source: 'call',
        tags: ['vip', 'семья'],
        openDeal: null,
      });
      const id = body.customer.customer.id;
      const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
      expect(row).toMatchObject({
        manualName: 'Айгуль Касымова',
        name: null,
        phone,
        instagram: 'aigul.travel',
        source: 'call',
        sourceNote: 'Позвонила по рекламе',
      });
      const identities = await world.db
        .select({
          channel: customerIdentities.channel,
          kind: customerIdentities.kind,
          externalId: customerIdentities.externalId,
          manual: customerIdentities.manual,
        })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, id))
        .orderBy(asc(customerIdentities.channel));
      expect(identities).toEqual([
        {
          channel: 'instagram',
          kind: 'instagram_username',
          externalId: 'aigul.travel',
          manual: true,
        },
        { channel: 'whatsapp', kind: 'phone', externalId: phone, manual: true },
      ]);
    });

    it('adds a customer by the name alone (one who came to the office)', async () => {
      const body = await added({ name: 'Бакыт', source: 'office' });
      expect(body.customer.customer.phone).toBeNull();
      expect(body.customer.instagram).toBeNull();
    });

    it('gives the customer who has the number already, and makes no second one', async () => {
      const phone = numberOf();
      const first = await added({ name: 'Первый', phone });
      const before = await world.db.select({ id: customers.id }).from(customers);
      const again = await add({ name: 'Второй', phone: `+${phone}` });
      expect(again.statusCode).toBe(200);
      const body = CustomerCreateResponseSchema.parse(again.json());
      expect(body).toMatchObject({ created: false, matchedBy: 'phone' });
      expect(body.customer.customer.id).toBe(first.customer.customer.id);
      expect(body.customer.customer.manualName).toBe('Первый');
      expect(await world.db.select({ id: customers.id }).from(customers)).toHaveLength(
        before.length,
      );
    });

    it('gives the customer who has the Instagram username already', async () => {
      const first = await added({ name: 'Инста', instagram: 'repeat.user' });
      const again = await add({ name: 'Другая', instagram: '@Repeat.User' });
      expect(again.statusCode).toBe(200);
      expect(CustomerCreateResponseSchema.parse(again.json())).toMatchObject({
        created: false,
        matchedBy: 'instagram',
        customer: { customer: { id: first.customer.customer.id } },
      });
    });

    it('finds a customer who wrote in WhatsApp by the number of the message', async () => {
      const { customerId, conversation } = await world.deal('discovery');
      const phone = numberOf();
      await world.db.update(customers).set({ phone }).where(eq(customers.id, customerId));
      await world.db
        .insert(customerIdentities)
        .values({ customerId, channel: 'whatsapp', kind: 'phone', externalId: phone });
      const again = await add({ name: 'Айгуль', phone });
      expect(again.statusCode).toBe(200);
      const body = CustomerCreateResponseSchema.parse(again.json());
      expect(body.customer.customer.id).toBe(customerId);
      expect(body.customer.openDeal?.stage).toBe('discovery');
      expect(conversation.customerId).toBe(customerId);
    });

    it('two managers adding one number at once make one customer', async () => {
      const phone = numberOf();
      const [a, b] = await Promise.all([
        add({ name: 'Первая', phone }),
        add({ name: 'Вторая', phone }, world.admin),
      ]);
      expect([a.statusCode, b.statusCode].sort()).toEqual([200, 201]);
      const ids = [a, b].map(
        (response) => CustomerCreateResponseSchema.parse(response.json()).customer.customer.id,
      );
      expect(ids[0]).toBe(ids[1]);
      const rows = await world.db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(and(eq(customerIdentities.kind, 'phone'), eq(customerIdentities.externalId, phone)));
      expect(rows).toEqual([{ id: ids[0] }]);
    });

    it('the database keeps one customer per number of an identity', async () => {
      const phone = numberOf();
      const first = await added({ name: 'Один', phone });
      const [other] = await world.db.insert(customers).values({}).returning({ id: customers.id });
      await expect(
        world.db.insert(customerIdentities).values({
          customerId: other!.id,
          channel: 'whatsapp',
          kind: 'phone',
          externalId: phone,
          manual: true,
        }),
      ).rejects.toThrow();
      expect(first.created).toBe(true);
    });

    it.each([
      [{ name: '' }, 'name'],
      [{ name: 'Айгуль', phone: '0555 123 456' }, 'phone'],
      [{ name: 'Айгуль', instagram: 'не ник' }, 'instagram'],
      [{ name: 'Айгуль', source: 'tiktok' }, 'source'],
      [{ name: 'Айгуль', passport: 'AN1234567' }, ''],
    ])('refuses %j at its field', async (body, field) => {
      const response = await add(body);
      expect(response.statusCode).toBe(400);
      const issues = ApiErrorSchema.parse(response.json()).issues ?? [];
      if (field !== '') expect(issues.map((issue) => issue.path[0])).toContain(field);
    });

    it('needs a signed-in manager', async () => {
      expect((await add({ name: 'Никто' }, null)).statusCode).toBe(401);
    });
  });

  describe('the customer writes later', () => {
    it('a message from the number finds the customer a manager added', async () => {
      const phone = numberOf();
      const body = await added({ name: 'Позвонила', phone, source: 'call' });
      const store = new ConversationsStore(
        world.pool,
        new ContactPolicy(
          new SettingsService(
            {
              load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]),
            },
            { warn: () => undefined },
          ),
        ),
      );
      const outcome = await store.recordInbound({
        channel: 'whatsapp',
        identities: [
          { kind: 'phone', externalId: phone },
          { kind: 'lid', externalId: '123456789012345' },
        ],
        name: 'Aigul',
        externalId: `manual-${crypto.randomUUID()}`,
        type: 'text',
        text: 'Здравствуйте',
        occurredAt: new Date(),
      });
      expect(outcome.outcome).toBe('created');
      if (outcome.outcome === 'refused') return;
      expect(outcome.customerId).toBe(body.customer.customer.id);
      const [row] = await world.db
        .select()
        .from(customers)
        .where(eq(customers.id, outcome.customerId));
      // The manager's name stays first; the one the customer gave is added beside it.
      expect(row).toMatchObject({ manualName: 'Позвонила', name: 'Aigul', phone });
      const kinds = await world.db
        .select({ kind: customerIdentities.kind, manual: customerIdentities.manual })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, outcome.customerId))
        .orderBy(asc(customerIdentities.kind));
      expect(kinds).toEqual([
        { kind: 'lid', manual: false },
        { kind: 'phone', manual: true },
      ]);
      const chats = await world.db
        .select({ customerId: conversations.customerId })
        .from(conversations)
        .where(eq(conversations.customerId, outcome.customerId));
      expect(chats).toHaveLength(1);
      // The list: the latest contact is the message now.
      const found = await list(`?q=${phone.slice(-6)}`);
      expect(idsOf(found.customers)).toEqual([outcome.customerId]);
    });
  });

  describe('the customer writes at the same moment, or from the archive', () => {
    const storeFor = (phone: string) =>
      new ConversationsStore(
        world.pool,
        new ContactPolicy(
          new SettingsService(
            {
              load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]),
            },
            { warn: () => undefined },
          ),
        ),
      );
    const writes = (store: ConversationsStore, phone: string) =>
      store.recordInbound({
        channel: 'whatsapp',
        identities: [{ kind: 'phone', externalId: phone }],
        externalId: `manual-${crypto.randomUUID()}`,
        type: 'text',
        text: 'Здравствуйте',
        occurredAt: new Date(),
      });

    it('a manager adding the number while the customer writes it: one customer', async () => {
      for (let round = 0; round < 3; round += 1) {
        const phone = numberOf();
        const [response, outcome] = await Promise.all([
          add({ name: 'Гонка', phone }),
          writes(storeFor(phone), phone),
        ]);
        expect([200, 201]).toContain(response.statusCode);
        if (outcome.outcome === 'refused') throw new Error('refused');
        const rows = await world.db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(
            and(eq(customerIdentities.kind, 'phone'), eq(customerIdentities.externalId, phone)),
          );
        expect(rows).toHaveLength(1);
        expect(rows[0]!.id).toBe(outcome.customerId);
        expect(CustomerCreateResponseSchema.parse(response.json()).customer.customer.id).toBe(
          outcome.customerId,
        );
      }
    });

    it('a customer in the archive who writes again comes back from it, with a line in the history', async () => {
      const phone = numberOf();
      const body = await added({ name: 'Из архива', phone });
      const id = body.customer.customer.id;
      expect(
        (await world.call('PATCH', `/customers/${id}`, { body: { archived: true } })).statusCode,
      ).toBe(200);
      expect(idsOf((await list('?archived=yes')).customers)).toContain(id);

      const outcome = await writes(storeFor(phone), phone);
      if (outcome.outcome === 'refused') throw new Error('refused');
      expect(outcome.customerId).toBe(id);

      const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
      expect(row!.archivedAt).toBeNull();
      expect(idsOf((await list('?archived=yes')).customers)).not.toContain(id);
      const history = await world.db
        .select({
          field: customerChanges.field,
          before: customerChanges.before,
          after: customerChanges.after,
          managerId: customerChanges.managerId,
        })
        .from(customerChanges)
        .where(and(eq(customerChanges.customerId, id), eq(customerChanges.field, 'archived')))
        .orderBy(asc(customerChanges.at), asc(customerChanges.id));
      expect(history.at(-1)).toEqual({
        field: 'archived',
        before: 'true',
        after: 'false',
        managerId: null,
      });
      // Written again, nothing more is recorded.
      await writes(storeFor(phone), phone);
      const again = await world.db
        .select()
        .from(customerChanges)
        .where(and(eq(customerChanges.customerId, id), eq(customerChanges.field, 'archived')));
      expect(again).toHaveLength(history.length);
    });
  });

  describe('GET /customers', () => {
    let named: CustomerListItem;
    let tagged: CustomerListItem;
    let withDeal: string;

    beforeAll(async () => {
      named = (await added({ name: 'Жылдыз Поиск', instagram: 'zhyldyz.find', source: 'referral' }))
        .customer;
      tagged = (await added({ name: 'Меточный', tags: ['горы'], source: 'office' })).customer;
      const deal = await world.deal('lead', [], { assignedManagerId: world.manager.manager.id });
      withDeal = deal.customerId;
      await world.db
        .update(conversations)
        .set({ lastCustomerMessageAt: new Date(Date.now() + 60_000) })
        .where(eq(conversations.id, deal.conversation.id));
    });

    it('the latest contact first, the open deal with its manager', async () => {
      const page = await list();
      expect(page.customers[0]!.customer.id).toBe(withDeal);
      expect(page.customers[0]!.openDeal).toMatchObject({
        stage: 'lead',
        assignedManager: { id: world.manager.manager.id },
      });
      const times = page.customers.map((item) => item.lastContactAt);
      expect([...times].sort().reverse()).toEqual(times);
    });

    it.each([
      ['by a part of the name', '?q=%D0%BF%D0%BE%D0%B8%D1%81%D0%BA'],
      ['by the username', '?q=%40zhyldyz'],
    ])('searches %s', async (_, query) => {
      expect(idsOf((await list(query)).customers)).toEqual([named.customer.id]);
    });

    it('searches by a tag and filters by one', async () => {
      expect(idsOf((await list(`?q=${encodeURIComponent('гор')}`)).customers)).toEqual([
        tagged.customer.id,
      ]);
      expect(idsOf((await list(`?tag=${encodeURIComponent('Горы')}`)).customers)).toEqual([
        tagged.customer.id,
      ]);
    });

    it('filters by the source, the manager and the open deal', async () => {
      expect(idsOf((await list('?source=referral')).customers)).toEqual([named.customer.id]);
      expect(idsOf((await list(`?manager=${world.manager.manager.id}`)).customers)).toEqual([
        withDeal,
      ]);
      const open = idsOf((await list('?openDeal=yes')).customers);
      expect(open).toContain(withDeal);
      expect(open).not.toContain(named.customer.id);
      const none = idsOf((await list('?openDeal=no')).customers);
      expect(none).toContain(named.customer.id);
      expect(none).not.toContain(withDeal);
    });

    it('leaves an erased customer out', async () => {
      const [erased] = await world.db
        .insert(customers)
        .values({ erasedAt: HOUR_AGO, manualName: null })
        .returning({ id: customers.id });
      expect(idsOf((await list()).customers)).not.toContain(erased!.id);
    });

    it('pages by the cursor without repeats', async () => {
      for (let index = 0; index < 52; index += 1) {
        await world.db.insert(customers).values({ manualName: `Пачка ${index}` });
      }
      const first = await list();
      expect(first.customers).toHaveLength(50);
      expect(first.nextBefore).not.toBeNull();
      const second = await list(`?before=${first.nextBefore}`);
      const all = [...idsOf(first.customers), ...idsOf(second.customers)];
      expect(new Set(all).size).toBe(all.length);
    });

    it('finds a customer by the number as it is dialled at home: a 0 for the country code', async () => {
      const phone = numberOf();
      const body = await added({ name: 'Набирают с нуля', phone });
      const local = `0${phone.slice(-9)}`;
      const spaced = `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
      for (const q of [local, spaced]) {
        expect(idsOf((await list(`?q=${encodeURIComponent(q)}`)).customers)).toEqual([
          body.customer.customer.id,
        ]);
      }
    });

    it('takes a search of spaces alone for no search', async () => {
      const all = await list();
      const blank = await list(`?q=${encodeURIComponent('   ')}`);
      expect(idsOf(blank.customers)).toEqual(idsOf(all.customers));
    });

    it('refuses a malformed filter', async () => {
      expect((await world.call('GET', '/customers?openDeal=maybe')).statusCode).toBe(400);
      expect((await world.call('GET', '/customers?manager=me')).statusCode).toBe(400);
    });
  });

  it('keeps the tags of an added customer', async () => {
    const body = await added({ name: 'С метками', tags: ['a', 'b'] });
    const tags = await world.db
      .select({ tag: customerTags.tag })
      .from(customerTags)
      .where(eq(customerTags.customerId, body.customer.customer.id))
      .orderBy(asc(customerTags.tag));
    expect(tags).toEqual([{ tag: 'a' }, { tag: 'b' }]);
    expect(
      await world.db.select().from(deals).where(eq(deals.customerId, body.customer.customer.id)),
    ).toEqual([]);
  });
});
