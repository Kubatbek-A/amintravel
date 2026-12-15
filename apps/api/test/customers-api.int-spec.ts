import { randomUUID } from 'node:crypto';
import {
  ConversationsErrorCode,
  CrmTagsResponseSchema,
  CUSTOMER_ERASE_WORD,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  CustomerCardSchema,
  CustomerErrorCode,
  DealErrorCode,
  DealNoteViewSchema,
} from '@amin/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import {
  conversations,
  customerNotes,
  customers,
  customerTags,
  deals,
  messages,
} from '../src/db/schema.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';

const SOME_ID = '01923d4e-0000-7000-8000-000000000000';

/** `GET`/`PATCH /customers/:id`, the notes, `GET /crm/tags` (stage 8, part 8). */
describe('the card of a customer', () => {
  let world: DealWorld;
  let listener: pg.PoolClient;
  const received: Record<string, unknown>[] = [];

  const url = (id: string) => `/customers/${id}`;
  const read = async (id: string, as?: SignedInManager | null) => {
    const response = await world.call('GET', url(id), { as });
    expect(response.statusCode).toBe(200);
    return CustomerCardSchema.parse(response.json());
  };
  const patch = (id: string, body: object) => world.call('PATCH', url(id), { body });
  const addNote = (id: string, text: string) =>
    world.call('POST', `${url(id)}/notes`, { body: { text } });
  const tagsOf = async (id: string) =>
    (await world.db.select().from(customerTags).where(eq(customerTags.customerId, id)))
      .map((row) => row.tag)
      .sort();
  const erase = (id: string) =>
    world.call('POST', `${url(id)}/erase`, {
      as: world.admin,
      body: { confirm: CUSTOMER_ERASE_WORD },
    });
  const suggestions = async (query = '') => {
    const response = await world.call('GET', `/crm/tags${query}`);
    expect(response.statusCode).toBe(200);
    return CrmTagsResponseSchema.parse(response.json()).tags;
  };
  /** Everything announced so far; a marker sent after it comes after it. */
  const announced = async () => {
    const marker = randomUUID();
    await world.pool.query('SELECT pg_notify($1, $2)', [
      CHANGES_CHANNEL,
      JSON.stringify({ marker }),
    ]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    return received.filter((event) => !('marker' in event));
  };
  const customerEvents = async () =>
    (await announced()).filter((event) => event['type'] === 'customer.updated');

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    listener = await world.pool.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  }, 60_000);

  afterAll(async () => {
    await listener.query('UNLISTEN *');
    listener.release();
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
    await announced();
    received.length = 0;
  });

  describe('access', () => {
    it('is closed without a session', async () => {
      for (const [method, path] of [
        ['GET', url(SOME_ID)],
        ['PATCH', url(SOME_ID)],
        ['POST', `${url(SOME_ID)}/notes`],
        ['GET', '/crm/tags'],
      ] as const) {
        const body = method === 'GET' ? {} : { body: {} };
        expect((await world.call(method, path, { as: null, ...body })).statusCode).toBe(401);
      }
    });

    it('answers both roles', async () => {
      const { customerId } = await world.deal('lead');
      await expect(read(customerId)).resolves.toBeDefined();
      await expect(read(customerId, world.admin)).resolves.toBeDefined();
    });

    it('answers 404 with its code for a customer not there, 400 for a malformed id', async () => {
      for (const [method, path, body] of [
        ['GET', url(SOME_ID), undefined],
        ['PATCH', url(SOME_ID), { tags: ['a'] }],
        ['POST', `${url(SOME_ID)}/notes`, { text: 'x' }],
      ] as const) {
        const response = await world.call(method, path, body === undefined ? {} : { body });
        expect(response.statusCode).toBe(404);
        expect(world.codeOf(response)).toBe(CustomerErrorCode.notFound);
      }
      expect((await world.call('GET', url('not-a-uuid'))).statusCode).toBe(400);
    });
  });

  describe('reading', () => {
    it('shows the customer, the source, the notes, the conversations and the deals', async () => {
      const deal = await world.deal('lead', [], {
        destination: 'Турция',
        amount: 1_000,
        currency: 'USD',
        assignedManagerId: world.manager.manager.id,
      });
      await world.db
        .update(customers)
        .set({ source: 'ad', sourceNote: 'Реклама' })
        .where(eq(customers.id, deal.customerId));
      await world.db.insert(customerTags).values({ customerId: deal.customerId, tag: 'vip' });
      expect(
        (await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Раз' } })).statusCode,
      ).toBe(201);

      const card = await read(deal.customerId);

      expect(card.customer).toMatchObject({
        id: deal.customerId,
        name: 'Айгуль',
        phone: '996555123456',
        erasedAt: null,
      });
      expect(card).toMatchObject({ source: 'ad', sourceNote: 'Реклама', tags: ['vip'] });
      expect(card.notes).toEqual([expect.objectContaining({ text: 'Раз', dealId: deal.id })]);
      expect(card.conversations).toEqual([
        expect.objectContaining({ id: deal.conversation.id, channel: 'whatsapp', mode: 'ai' }),
      ]);
      expect(card.deals).toEqual([
        expect.objectContaining({
          id: deal.id,
          stage: 'lead',
          destination: 'Турция',
          amount: 1_000,
          currency: 'USD',
          assignedManager: { id: world.manager.manager.id, name: world.manager.manager.name },
        }),
      ]);
      expect(card.assignedManager).toEqual({
        id: world.manager.manager.id,
        name: world.manager.manager.name,
      });
      expect(Object.keys(card).sort()).toEqual([
        'aiOff',
        'archivedAt',
        'assignedManager',
        'birthday',
        'changes',
        'city',
        'conversations',
        'createdAt',
        'customer',
        'deals',
        'email',
        'instagram',
        'notCustomer',
        'notes',
        'phones',
        'source',
        'sourceNote',
        'tags',
      ]);
      expect(card.notCustomer).toBeNull();
    });

    it('shows every deal, newest first, and the customer without a deal', async () => {
      const newer = await world.deal('lost');
      const [older] = await world.db
        .insert(deals)
        .values({
          customerId: newer.customerId,
          conversationId: newer.conversation.id,
          stage: 'returned',
          factsSince: HOUR_AGO,
          stageChangedAt: HOUR_AGO,
          touchedAt: HOUR_AGO,
          closedAt: HOUR_AGO,
          createdAt: new Date(HOUR_AGO.getTime() - 86_400_000),
        })
        .returning({ id: deals.id });

      const card = await read(newer.customerId);
      expect(card.deals.map((row) => row.id)).toEqual([newer.id, older!.id]);

      const alone = await world.fixtures.conversation({ name: 'Без сделки' });
      await expect(read(alone.customerId)).resolves.toMatchObject({
        deals: [],
        conversations: [{ id: alone.id }],
      });
    });

    it('shows every conversation of the customer', async () => {
      const first = await world.deal('lead');
      const [second] = await world.db
        .insert(conversations)
        .values({ customerId: first.customerId, channel: 'instagram', mode: 'human' })
        .returning({ id: conversations.id });

      const card = await read(first.customerId);
      expect(new Set(card.conversations.map((row) => row.id))).toEqual(
        new Set([first.conversation.id, second!.id]),
      );
    });

    it('shows no more than the latest hundred notes', async () => {
      const { customerId } = await world.deal('lead');
      await world.db
        .insert(customerNotes)
        .values(Array.from({ length: 105 }, (_, i) => ({ customerId, text: `Заметка ${i}` })));
      const card = await read(customerId);
      expect(card.notes).toHaveLength(100);
    });
  });

  describe('the tags', () => {
    it('stores them lower case, without repeats, and answers with the card', async () => {
      const { customerId } = await world.deal('lead');

      const response = await patch(customerId, { tags: [' VIP ', 'vip', 'Бали'] });

      expect(response.statusCode).toBe(200);
      expect([...CustomerCardSchema.parse(response.json()).tags].sort()).toEqual(['vip', 'бали']);
      expect(await tagsOf(customerId)).toEqual(['vip', 'бали']);
    });

    it('replaces the whole list', async () => {
      const { customerId } = await world.deal('lead');
      await patch(customerId, { tags: ['a', 'b'] });
      await patch(customerId, { tags: ['b', 'c'] });
      expect(await tagsOf(customerId)).toEqual(['b', 'c']);
      await patch(customerId, { tags: [] });
      expect(await tagsOf(customerId)).toEqual([]);
    });

    it('takes twenty tags and refuses more', async () => {
      const { customerId } = await world.deal('lead');
      const twenty = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `tag-${i}`);
      expect((await patch(customerId, { tags: twenty })).statusCode).toBe(200);
      expect((await patch(customerId, { tags: [...twenty, 'one-more'] })).statusCode).toBe(400);
      expect(await tagsOf(customerId)).toHaveLength(CUSTOMER_TAGS_MAX);
    });

    it('refuses a tag too long, empty, or with a control character', async () => {
      const { customerId } = await world.deal('lead');
      for (const tags of [['a'.repeat(CUSTOMER_TAG_MAX + 1)], ['   '], ['a\0b'], ['a\nb'], 'vip']) {
        expect((await patch(customerId, { tags })).statusCode).toBe(400);
      }
      expect(await tagsOf(customerId)).toEqual([]);
    });

    it('holds twenty when two managers save at once', async () => {
      const { customerId } = await world.deal('lead');
      const list = (prefix: string) =>
        Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `${prefix}-${i}`);

      const answers = await Promise.all(
        Array.from({ length: 6 }, (_, i) => patch(customerId, { tags: list(`set${i}`) })),
      );

      expect(answers.map((answer) => answer.statusCode)).toEqual(Array(6).fill(200));
      const tags = await tagsOf(customerId);
      expect(tags).toHaveLength(CUSTOMER_TAGS_MAX);
      expect(new Set(tags.map((tag) => tag.split('-')[0])).size).toBe(1);
    });
  });

  describe('the source', () => {
    it('sets the source and the words about it, and takes them away', async () => {
      const { customerId } = await world.deal('lead');

      expect(
        CustomerCardSchema.parse(
          (await patch(customerId, { source: 'referral', sourceNote: ' от Анны ' })).json(),
        ),
      ).toMatchObject({ source: 'referral', sourceNote: 'от Анны' });

      await expect(patch(customerId, { source: null, sourceNote: null })).resolves.toMatchObject({
        statusCode: 200,
      });
      await expect(read(customerId)).resolves.toMatchObject({ source: null, sourceNote: null });
    });

    it('refuses what is not a source, an empty body, an unknown field', async () => {
      const { customerId } = await world.deal('lead');
      for (const body of [{ source: 'elsewhere' }, {}, { passport: 'AN123' }, { sourceNote: '' }]) {
        expect((await patch(customerId, body)).statusCode).toBe(400);
      }
    });
  });

  describe('the events', () => {
    it('announces a change of the source, by the id only', async () => {
      const { customerId } = await world.deal('lead');
      await announced();
      received.length = 0;

      await patch(customerId, { source: 'ad' });

      await expect(customerEvents()).resolves.toEqual([{ type: 'customer.updated', customerId }]);
    });

    it('announces a change of the tags', async () => {
      const { customerId } = await world.deal('lead');
      received.length = 0;
      await patch(customerId, { tags: ['vip'] });
      await expect(customerEvents()).resolves.toEqual([{ type: 'customer.updated', customerId }]);
    });

    it('announces nothing when nothing changed', async () => {
      const { customerId } = await world.deal('lead');
      await patch(customerId, { source: 'ad', tags: ['vip'] });
      await announced();
      received.length = 0;

      await patch(customerId, { source: 'ad', tags: ['vip'] });

      await expect(customerEvents()).resolves.toEqual([]);
    });

    it('announces a new name, so the table of deals and the queue read it again', async () => {
      const { customerId } = await world.deal('lead');
      received.length = 0;
      const response = await world.call('PUT', `${url(customerId)}/name`, {
        body: { name: 'Новое имя' },
      });
      expect(response.statusCode).toBe(200);
      await expect(customerEvents()).resolves.toEqual([{ type: 'customer.updated', customerId }]);
    });

    it('announces an erasure', async () => {
      const { customerId } = await world.deal('lead');
      received.length = 0;
      expect((await erase(customerId)).statusCode).toBe(200);
      await expect(customerEvents()).resolves.toContainEqual({
        type: 'customer.updated',
        customerId,
      });
    });
  });

  describe('the notes', () => {
    it('writes a note on the customer, with no deal, and leaves the clock of the deal', async () => {
      const deal = await world.deal('lead');

      const response = await addNote(deal.customerId, 'Перезвонить');

      expect(response.statusCode).toBe(201);
      expect(DealNoteViewSchema.parse(response.json())).toMatchObject({
        dealId: null,
        text: 'Перезвонить',
      });
      const [row] = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, deal.customerId));
      expect(row).toMatchObject({ dealId: null, managerId: world.manager.manager.id });
      expect((await world.row(deal.id)).touchedAt).toEqual(HOUR_AGO);
    });

    it('refuses an empty note or one too long', async () => {
      const { customerId } = await world.deal('lead');
      expect((await addNote(customerId, '   ')).statusCode).toBe(400);
      expect((await addNote(customerId, 'a'.repeat(2_001))).statusCode).toBe(400);
    });

    it('lets its author delete it, as on the deal', async () => {
      const { customerId } = await world.deal('lead');
      const note = DealNoteViewSchema.parse((await addNote(customerId, 'Моя')).json());
      expect((await world.call('DELETE', `/notes/${note.id}`)).statusCode).toBe(204);
      await expect(read(customerId)).resolves.toMatchObject({ notes: [] });
    });
  });

  describe('an erased customer', () => {
    const filled = async () => {
      const deal = await world.deal('lead', [], {
        destination: 'Бали',
        amount: 500,
        currency: 'USD',
      });
      expect(
        (await patch(deal.customerId, { tags: ['vip'], source: 'ad', sourceNote: 'реклама' }))
          .statusCode,
      ).toBe(200);
      expect((await addNote(deal.customerId, 'Личное')).statusCode).toBe(201);
      return deal;
    };

    it('erases the tags, the notes and the words about the source, and keeps the category', async () => {
      const deal = await filled();

      expect((await erase(deal.customerId)).statusCode).toBe(200);

      expect(await tagsOf(deal.customerId)).toEqual([]);
      expect(
        await world.db
          .select()
          .from(customerNotes)
          .where(eq(customerNotes.customerId, deal.customerId)),
      ).toEqual([]);
      const [row] = await world.db
        .select({ source: customers.source, sourceNote: customers.sourceNote })
        .from(customers)
        .where(eq(customers.id, deal.customerId));
      expect(row).toEqual({ source: 'ad', sourceNote: null });
      await expect(suggestions()).resolves.toEqual([]);
    });

    it('shows only the accounts: no name, number, tags, notes or words about the source', async () => {
      const deal = await filled();
      await erase(deal.customerId);

      const card = await read(deal.customerId);

      expect(card.customer.erasedAt).not.toBeNull();
      expect(card.customer).toEqual({
        id: deal.customerId,
        name: null,
        manualName: null,
        phone: null,
        contactName: null,
        whatsappName: null,
        avatarUrl: null,
        erasedAt: card.customer.erasedAt,
      });
      expect(card).toMatchObject({ source: 'ad', sourceNote: null, tags: [], notes: [] });
      expect(card.deals).toEqual([
        expect.objectContaining({ id: deal.id, destination: 'Бали', amount: 500 }),
      ]);
      expect(JSON.stringify(card)).not.toContain('Айгуль');
    });

    it('refuses a change and a note: 409', async () => {
      const deal = await filled();
      await erase(deal.customerId);

      for (const answer of [
        await patch(deal.customerId, { tags: ['новая'] }),
        await patch(deal.customerId, { source: 'referral' }),
        await addNote(deal.customerId, 'Поздно'),
      ]) {
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.customerErased);
      }
      expect(await tagsOf(deal.customerId)).toEqual([]);
      await expect(read(deal.customerId)).resolves.toMatchObject({ source: 'ad', notes: [] });
    });

    it.each([
      ['a change', (id: string) => patch(id, { tags: ['поздно'], source: 'referral' })],
      ['a note', (id: string) => addNote(id, 'Поздно')],
    ])('makes %s wait for an erasure under way, and write nothing after it', async (_, act) => {
      const deal = await world.deal('lead');
      const erasure = await world.pool.connect();
      try {
        await erasure.query('BEGIN');
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [deal.customerId]);
        const write = act(deal.customerId);
        await world.oneQueryWaits();
        await erasure.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
          deal.customerId,
        ]);
        await erasure.query('COMMIT');
        const answer = await write;
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.customerErased);
      } finally {
        erasure.release();
      }
      expect(await tagsOf(deal.customerId)).toEqual([]);
      expect(
        await world.db
          .select()
          .from(customerNotes)
          .where(eq(customerNotes.customerId, deal.customerId)),
      ).toEqual([]);
      const [row] = await world.db
        .select({ source: customers.source })
        .from(customers)
        .where(eq(customers.id, deal.customerId));
      expect(row!.source).toBeNull();
    });
  });

  describe('the locks', () => {
    it('does not wait for a conversation a reply of the AI holds', async () => {
      const deal = await world.deal('lead');
      const reply = await world.pool.connect();
      try {
        await reply.query('BEGIN');
        await reply.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
          deal.conversation.id,
        ]);

        expect((await patch(deal.customerId, { tags: ['a'], source: 'ad' })).statusCode).toBe(200);
        expect((await addNote(deal.customerId, 'Пока отвечает AI')).statusCode).toBe(201);
      } finally {
        await reply.query('COMMIT');
        reply.release();
      }
    });
  });

  describe('«AI не отвечает этому клиенту» (stage 10, part 20)', () => {
    const returnToAi = (id: string) => world.call('POST', `/conversations/${id}/return-to-ai`);
    const conversationRow = async (id: string) =>
      (await world.db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
    const notesOf = async (id: string) =>
      (
        await world.db
          .select({ text: messages.text })
          .from(messages)
          .where(and(eq(messages.conversationId, id), eq(messages.author, 'system')))
          .orderBy(asc(messages.occurredAt), asc(messages.id))
      ).map((row) => row.text);

    it('a manager marks it: the conversation of the AI is theirs, «Вернуть AI» is refused until it is cleared', async () => {
      const deal = await world.deal('lead');
      expect(await read(deal.customerId)).toMatchObject({ aiOff: false });

      const marked = await patch(deal.customerId, { aiOff: true });

      expect(marked.statusCode).toBe(200);
      expect(CustomerCardSchema.parse(marked.json())).toMatchObject({
        aiOff: true,
        conversations: [{ id: deal.conversation.id, mode: 'human' }],
      });
      expect(await conversationRow(deal.conversation.id)).toMatchObject({ mode: 'human' });
      expect(await world.holderOf(deal.customerId)).toBe(world.manager.manager.id);
      const refused = await returnToAi(deal.conversation.id);
      expect(refused.statusCode).toBe(409);
      expect(world.codeOf(refused)).toBe(ConversationsErrorCode.aiOff);
      expect((await conversationRow(deal.conversation.id)).mode).toBe('human');

      const cleared = await patch(deal.customerId, { aiOff: false });

      expect(cleared.statusCode).toBe(200);
      expect(CustomerCardSchema.parse(cleared.json())).toMatchObject({ aiOff: false });
      expect((await conversationRow(deal.conversation.id)).mode).toBe('human');
      expect((await returnToAi(deal.conversation.id)).statusCode).toBe(200);
      expect((await conversationRow(deal.conversation.id)).mode).toBe('ai');
      expect(await notesOf(deal.conversation.id)).toEqual([
        expect.stringContaining('отметил: AI не отвечает этому клиенту'),
        expect.stringContaining('снял отметку «AI не отвечает этому клиенту»'),
        expect.stringContaining('вернул диалог AI'),
      ]);
    });

    it('an administrator marks it too; an erased customer is refused', async () => {
      const deal = await world.deal('lead');
      const asAdmin = await world.call('PATCH', url(deal.customerId), {
        as: world.admin,
        body: { aiOff: true },
      });
      expect(asAdmin.statusCode).toBe(200);

      expect((await erase(deal.customerId)).statusCode).toBe(200);
      expect((await patch(deal.customerId, { aiOff: false })).statusCode).toBe(409);
    });
  });

  describe('the suggestions of tags', () => {
    const tagged = async (...tags: string[]) => {
      const { customerId } = await world.deal('lead');
      await world.db.insert(customerTags).values(tags.map((tag) => ({ customerId, tag })));
    };

    it('gives the distinct tags by prefix, in order, and nothing else', async () => {
      await tagged('vip', 'виза', 'горы');
      await tagged('vip', 'визит');

      const response = await world.call('GET', '/crm/tags?prefix=ВИ');

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ tags: ['виза', 'визит'] });
    });

    it('gives the first twenty without a prefix', async () => {
      await tagged(...Array.from({ length: 25 }, (_, i) => `tag-${String(i).padStart(2, '0')}`));

      const tags = await suggestions();

      expect(tags).toHaveLength(20);
      expect(tags[0]).toBe('tag-00');
      expect(tags.at(-1)).toBe('tag-19');
    });

    it('reads a percent sign and an underscore literally', async () => {
      await tagged('a%b', 'a_b', 'axb');
      await expect(suggestions('?prefix=a%25')).resolves.toEqual(['a%b']);
      await expect(suggestions('?prefix=a_')).resolves.toEqual(['a_b']);
    });

    it('refuses a prefix too long', async () => {
      expect((await world.call('GET', `/crm/tags?prefix=${'a'.repeat(41)}`)).statusCode).toBe(400);
    });
  });
});
