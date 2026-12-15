import { type TodayKind, type TodayResponse, TodayResponseSchema } from '@amin/contracts';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { aiNoteText, aiQuestionText, noteText } from '../src/conversations/system-notes.js';
import {
  conversations,
  customers,
  deals,
  followUps,
  managers,
  messages,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);
const bishkekDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' });
const inDays = (days: number) => bishkekDay.format(NOW + days * DAY);

/** `assignedManagerId` — the holder of the customer (stage 10, part 57: the customer's). */
type ChatValues = Partial<typeof conversations.$inferInsert> & {
  assignedManagerId?: string | null;
};
type DealValues = Partial<typeof deals.$inferInsert> & { assignedManagerId?: string | null };

describe('GET /today', () => {
  let world: DealWorld;

  const read = async (query = '', as?: SignedInManager | null): Promise<TodayResponse> => {
    const response = await world.call('GET', `/today${query}`, { as });
    expect(response.statusCode).toBe(200);
    return TodayResponseSchema.parse(response.json());
  };
  const update = async (id: string, { assignedManagerId, ...values }: ChatValues) => {
    if (Object.keys(values).length > 0) {
      await world.db.update(conversations).set(values).where(eq(conversations.id, id));
    }
    if (assignedManagerId !== undefined) {
      const [row] = await world.db
        .select({ customerId: conversations.customerId })
        .from(conversations)
        .where(eq(conversations.id, id));
      await world.holder(row!.customerId, assignedManagerId);
    }
  };
  const updateDeal = async (id: string, values: DealValues) => {
    await world.db.update(deals).set(values).where(eq(deals.id, id));
  };
  const chat = async (values: ChatValues = {}) => {
    const conversation = await world.fixtures.conversation({ name: 'Айгуль' });
    if (Object.keys(values).length > 0) await update(conversation.id, values);
    return conversation;
  };
  /** A conversation of a manager in which the customer spoke last. */
  const waitingChat = (values: ChatValues = {}) =>
    chat({
      mode: 'human',
      lastCustomerMessageAt: ago(HOUR),
      lastMessageAt: ago(HOUR),
      ...values,
    });
  /** A deal without a move for three weeks. */
  const stuck = (stage: Parameters<DealWorld['deal']>[0], values: DealValues = {}) =>
    world.deal(stage, [], { stageChangedAt: ago(21 * DAY), touchedAt: ago(21 * DAY), ...values });
  const managerSaid = async (
    conversationId: string,
    occurredAt: Date,
    status = 'sent',
    heldAt: Date | null = null,
  ) => {
    await world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'manager',
      type: 'text',
      text: 'x',
      occurredAt,
      status: status as 'sent',
      heldAt,
    });
  };
  /** A message of the conversation; `createdAt` — when it was stored (stage 10, part 103). */
  const said = async (
    conversationId: string,
    author: 'customer' | 'manager',
    occurredAt: Date,
    createdAt: Date = occurredAt,
  ) => {
    await world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt,
      createdAt,
      status: author === 'customer' ? 'received' : 'sent',
    });
  };
  /** A note of the system in the conversation. */
  const systemNote = (conversationId: string, occurredAt: Date, text: string) =>
    world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'system',
      type: 'text',
      text,
      occurredAt,
      status: 'received',
    });

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  describe('access', () => {
    it('is closed without a session', async () => {
      const response = await world.call('GET', '/today', { as: null });
      expect(response.statusCode).toBe(401);
    });

    it('refuses an unknown scope', async () => {
      const response = await world.call('GET', '/today?scope=someone');
      expect(response.statusCode).toBe(400);
    });

    it('answers both roles and starts empty', async () => {
      await expect(read('', world.admin)).resolves.toEqual({
        items: [],
        counts: {
          customer_waiting: 0,
          handed_over: 0,
          reminder: 0,
          deal_stuck: 0,
          payment_due: 0,
        },
        total: 0,
      });
      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('gives as many of the first cases as asked, and counts them all', async () => {
      for (let i = 0; i < 3; i += 1) await waitingChat();

      const first = await read('?limit=2');
      expect(first.items).toHaveLength(2);
      expect(first.total).toBe(3);
      expect(first.counts.customer_waiting).toBe(3);
      expect((await read('?limit=3')).items).toHaveLength(3);
      expect((await world.call('GET', '/today?limit=201')).statusCode).toBe(400);
    });
  });

  describe('a customer waits', () => {
    // Stage 10, part 103: since the first word after the last reply, not the last word.
    it('is a conversation of a manager in which the customer spoke last, since their first word after the last reply', async () => {
      const conversation = await waitingChat();
      await said(conversation.id, 'customer', ago(5 * HOUR));
      await said(conversation.id, 'manager', ago(4 * HOUR));
      await said(conversation.id, 'customer', ago(3 * HOUR));
      await said(conversation.id, 'customer', ago(HOUR));

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'customer_wrote',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
        attention: null,
        question: null,
      });
      expect(counts.customer_waiting).toBe(1);
    });

    it('is a conversation the AI could not answer, since it began to wait', async () => {
      const conversation = await chat({ attention: 'ai_failed', attentionAt: ago(2 * HOUR) });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'ai_mark',
        conversationId: conversation.id,
        attention: 'ai_failed',
        since: ago(2 * HOUR).toISOString(),
      });
    });

    it('ends when a manager answers', async () => {
      const conversation = await waitingChat();
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when the conversation is closed', async () => {
      await waitingChat({ status: 'closed' });
      await chat({ status: 'closed', attention: 'ai_failed', attentionAt: ago(HOUR) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('stays when the answer did not go', async () => {
      const conversation = await waitingChat({ assignedManagerId: world.manager.manager.id });
      await managerSaid(conversation.id, ago(MINUTE), 'failed');
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'reply_failed',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
      });
    });

    it('stays when a reply of the AI did not go', async () => {
      const conversation = await chat({
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(MINUTE),
      });
      await world.db.insert(messages).values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'x',
        occurredAt: ago(MINUTE),
        status: 'failed',
      });

      await expect(read()).resolves.toMatchObject({ counts: { customer_waiting: 1 } });
    });

    it('ends when the next answer goes', async () => {
      const conversation = await waitingChat({ assignedManagerId: world.manager.manager.id });
      await managerSaid(conversation.id, ago(2 * MINUTE), 'failed');
      await managerSaid(conversation.id, ago(MINUTE));
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager answers a marked conversation from the phone', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(MINUTE),
        attention: 'ai_failed',
        attentionAt: ago(HOUR),
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(MINUTE),
      });
      await managerSaid(conversation.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    // Stage 10, part 57: the customer has a holder and the handover (an hour ago) is not answered
    // yet, so the case is also «handed over»: the longest wait of the conversation, never the mark.
    it('counts a new message of the customer from the handover, not from an old mark', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(HOUR),
        assignedManagerId: world.manager.manager.id,
        attention: 'ai_failed',
        attentionAt: ago(3 * HOUR),
        lastCustomerMessageAt: ago(MINUTE),
        lastMessageAt: ago(MINUTE),
      });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
        attention: null,
      });
    });

    it('stays when the answer after a failed one is held and has not gone', async () => {
      const conversation = await waitingChat({ assignedManagerId: world.manager.manager.id });
      await managerSaid(conversation.id, ago(2 * MINUTE), 'failed');
      await managerSaid(conversation.id, ago(MINUTE), 'queued', ago(MINUTE));
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ counts: { customer_waiting: 1 } });
    });

    it('is a word come late after the reply, older than it: a message of Instagram (stage 10, part 103)', async () => {
      const conversation = await chat({
        channel: 'instagram',
        mode: 'human',
        lastCustomerMessageAt: ago(20 * MINUTE),
        lastMessageAt: ago(10 * MINUTE),
      });
      await said(conversation.id, 'manager', ago(10 * MINUTE));
      // Written before the reply, stored after it.
      await said(conversation.id, 'customer', ago(20 * MINUTE), ago(MINUTE));

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'customer_wrote',
        conversationId: conversation.id,
        since: ago(20 * MINUTE).toISOString(),
      });

      // An answer after it ends it.
      const now = new Date();
      await said(conversation.id, 'manager', now, now);
      await update(conversation.id, { lastMessageAt: now });
      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('goes after the days of the window: the stuck deal shows then (stage 10, part 103)', async () => {
      const deal = await stuck('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(8 * DAY),
        lastMessageAt: ago(8 * DAY),
      });
      const failed = await waitingChat({
        lastCustomerMessageAt: ago(8 * DAY),
        lastMessageAt: ago(8 * DAY),
      });
      await managerSaid(failed.id, ago(8 * DAY - HOUR), 'failed');

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id });
      expect(counts.customer_waiting).toBe(0);

      await update(deal.conversation.id, {
        lastCustomerMessageAt: ago(6 * DAY),
        lastMessageAt: ago(6 * DAY),
      });
      await expect(read()).resolves.toMatchObject({
        items: [{ kind: 'customer_waiting', cause: 'customer_wrote', dealId: deal.id }],
      });
    });
  });

  describe('a note of the AI for the manager waits (stage 10, part 90)', () => {
    const noted = (conversationId: string, occurredAt: Date, text: string) =>
      world.db.insert(messages).values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'system',
        type: 'text',
        text,
        occurredAt,
        status: 'received',
      });

    it('is a conversation of the AI with a note for the manager, a question or another, since the first one', async () => {
      const conversation = await chat();
      await noted(
        conversation.id,
        ago(3 * HOUR),
        aiQuestionText('Есть ли бесплатный вход в парки?'),
      );
      await noted(conversation.id, ago(HOUR), aiQuestionText('Когда обновляли номера?'));
      // A note of a discount waits too; a note of the system of another kind does not.
      const other = await chat();
      await noted(other.id, ago(HOUR), aiNoteText('Клиент просит скидку'));
      const plain = await chat();
      await noted(plain.id, ago(HOUR), 'Диалог передан менеджеру');

      const { items, counts } = await read();

      expect(items).toHaveLength(2);
      expect(items.find((item) => item.conversationId === other.id)).toBeDefined();
      expect(items.find((item) => item.conversationId === conversation.id)).toMatchObject({
        kind: 'customer_waiting',
        cause: 'ai_question',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
        attention: null,
        question: 'Есть ли бесплатный вход в парки?',
      });
      expect(counts.customer_waiting).toBe(2);
    });

    it('ends when a manager takes the question off: nothing goes to the customer, the mode stays (stage 10, part 103)', async () => {
      const conversation = await chat();
      await noted(conversation.id, ago(HOUR), aiQuestionText('Есть ли аквапарк?'));
      const shown = await world.call('GET', `/conversations/${conversation.id}`);
      expect(shown.json()).toMatchObject({ aiQuestion: true });

      const off = await world.call('POST', `/conversations/${conversation.id}/dismiss-questions`);

      expect(off.statusCode).toBe(200);
      expect(off.json()).toMatchObject({ mode: 'ai', status: 'open', aiQuestion: false });
      await expect(read()).resolves.toMatchObject({ total: 0 });
      const notes = await world.db
        .select({ author: messages.author, text: messages.text })
        .from(messages)
        .where(eq(messages.conversationId, conversation.id))
        .orderBy(asc(messages.occurredAt));
      expect(notes.map((note) => note.author)).toEqual(['system', 'system']);
      expect(notes[1]!.text).toMatch(
        /^Вопрос бота снят: менеджер .+ решил, что ответ клиенту не нужен\.$/,
      );

      // Pressed again — nothing to take off; a new question waits again.
      const again = await world.call('POST', `/conversations/${conversation.id}/dismiss-questions`);
      expect(again.statusCode).toBe(200);
      expect(
        await world.db.select().from(messages).where(eq(messages.conversationId, conversation.id)),
      ).toHaveLength(2);
      await noted(
        conversation.id,
        new Date(Date.now() + 1_000),
        aiQuestionText('А пляж песчаный?'),
      );
      await expect(read()).resolves.toMatchObject({ total: 1 });
      const missing = await world.call(
        'POST',
        '/conversations/00000000-0000-7000-8000-000000000000/dismiss-questions',
      );
      expect(missing.statusCode).toBe(404);
    });

    it('counts from the oldest note of the window and gives its words, a long one cut (stage 10, part 103)', async () => {
      const conversation = await chat();
      await noted(conversation.id, ago(8 * DAY), aiQuestionText('Есть ли аквапарк?'));
      await noted(conversation.id, ago(2 * HOUR), aiNoteText('Клиент просит скидку 5%'));
      await noted(conversation.id, ago(HOUR), aiQuestionText('А пляж песчаный?'));
      const long = await chat();
      await noted(long.id, ago(HOUR), aiQuestionText('Б'.repeat(200)));

      const { items } = await read();

      expect(items.find((item) => item.conversationId === conversation.id)).toMatchObject({
        cause: 'ai_question',
        since: ago(2 * HOUR).toISOString(),
        question: 'Клиент просит скидку 5%',
      });
      expect(items.find((item) => item.conversationId === long.id)?.question).toBe(
        `${'Б'.repeat(119)}…`,
      );
    });

    it('ends when a manager answers or the mode changes, and is not one older than the window', async () => {
      const answered = await chat();
      await noted(answered.id, ago(3 * HOUR), aiQuestionText('Есть ли бесплатный вход в парки?'));
      await managerSaid(answered.id, ago(2 * HOUR));
      // Taken and given back to the AI after it.
      const taken = await chat({ modeChangedAt: ago(HOUR) });
      await noted(taken.id, ago(3 * HOUR), aiQuestionText('Есть ли аквапарк?'));
      const old = await chat();
      await noted(old.id, ago(8 * DAY), aiQuestionText('Есть ли аквапарк?'));

      await expect(read()).resolves.toMatchObject({ total: 0 });

      // A question after the manager's answer waits again.
      await noted(answered.id, ago(MINUTE), aiQuestionText('А пляж песчаный?'));
      const { items } = await read();
      expect(items.map((item) => item.conversationId)).toEqual([answered.id]);
    });
  });

  describe('handed over by the AI', () => {
    it('waits for somebody to take it, since the handover', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(2 * HOUR) });

      const { items, counts } = await read();

      expect(items[0]).toMatchObject({
        kind: 'handed_over',
        cause: 'handed_over',
        conversationId: conversation.id,
        since: ago(2 * HOUR).toISOString(),
      });
      expect(counts.handed_over).toBe(1);
    });

    it('is not a conversation a manager took: «Взять» hands over nothing (stage 10, part 103)', async () => {
      const conversation = await chat();

      const taken = await world.call('POST', `/conversations/${conversation.id}/takeover`);
      expect(taken.statusCode).toBe(200);

      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });

    it('says the AI does not answer there when the conversation went to the managers for it (stage 10, part 103)', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await systemNote(conversation.id, ago(HOUR), noteText({ reason: 'number_ai_off' }, null));

      await expect(read()).resolves.toMatchObject({
        items: [{ kind: 'handed_over', cause: 'ai_off', since: ago(HOUR).toISOString() }],
      });
    });

    it('goes after the days of the window (stage 10, part 103)', async () => {
      await chat({ mode: 'human', modeChangedAt: ago(8 * DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('stays for the holder of the customer: a taken customer is handed over still, until a manager answers', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(HOUR),
        assignedManagerId: world.manager.manager.id,
      });

      await expect(read()).resolves.toMatchObject({
        counts: { handed_over: 1 },
        items: [{ kind: 'handed_over', conversationId: conversation.id }],
      });
      await expect(read('?scope=all', world.admin)).resolves.toMatchObject({
        counts: { handed_over: 1 },
      });
    });

    it('ends with a message of a manager, a message from the phone at the very moment too', async () => {
      const answered = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await managerSaid(answered.id, ago(HOUR));
      const later = await chat({ mode: 'human', modeChangedAt: ago(3 * HOUR) });
      await managerSaid(later.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('stays while the message of the manager did not go', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await managerSaid(conversation.id, ago(MINUTE), 'failed');

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('stays when the only message of a manager is older than the handover', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await managerSaid(conversation.id, ago(5 * HOUR));

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('is not a conversation that was never handed over', async () => {
      await chat({ mode: 'human' });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('a deal is stuck', () => {
    it.each(['new_contact', 'discovery', 'offers_shown', 'tour_chosen'] as const)(
      'at %s after the early threshold',
      async (stage) => {
        const deal = await stuck(stage, {
          stageChangedAt: ago(6 * DAY),
          touchedAt: ago(6 * DAY),
        });

        const { items } = await read();

        expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id, stage });
      },
    );

    it('not before the early threshold', async () => {
      await stuck('discovery', { stageChangedAt: ago(4 * DAY), touchedAt: ago(4 * DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it.each(['lead', 'booked'] as const)('at %s after the late threshold', async (stage) => {
      const deal = await stuck(stage, {
        stageChangedAt: ago(3 * DAY),
        touchedAt: ago(3 * DAY),
        paymentDueOn: inDays(30),
      });

      const { items } = await read();

      expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id });
    });

    it('not before the late threshold', async () => {
      await stuck('lead', { stageChangedAt: ago(DAY), touchedAt: ago(DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it.each(['paid', 'in_trip'] as const)('never at %s', async (stage) => {
      await stuck(stage);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('never when closed', async () => {
      await world.deal('returned', [], { stageChangedAt: ago(30 * DAY), touchedAt: ago(30 * DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('since its latest move: the stage, a touch or a message', async () => {
      const deal = await stuck('lead');

      const { items } = await read();

      expect(items[0]!.since).toBe(ago(21 * DAY).toISOString());

      await updateDeal(deal.id, { touchedAt: ago(MINUTE) });
      await expect(read()).resolves.toMatchObject({ total: 0 });

      await updateDeal(deal.id, { touchedAt: ago(21 * DAY) });
      await update(deal.conversation.id, { lastMessageAt: ago(MINUTE) });
      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('by the thresholds of the settings', async () => {
      await stuck('lead', { stageChangedAt: ago(3 * DAY), touchedAt: ago(3 * DAY) });
      expect((await read()).total).toBe(1);

      const changed = await world.call('PUT', '/settings/crm.stuckDaysLate', {
        as: world.admin,
        body: { value: 4 },
      });
      expect(changed.statusCode).toBe(200);
      try {
        expect((await read()).total).toBe(0);
      } finally {
        await world.call('DELETE', '/settings/crm.stuckDaysLate', { as: world.admin });
      }
    });
  });

  describe('a payment is due', () => {
    /** A booking recent enough not to be stuck. */
    const booking = (values: DealValues = {}) => world.deal('booked', [], values);

    it('within the days of the warning, overdue too', async () => {
      const soon = await booking({ paymentDueOn: inDays(2) });
      const overdue = await booking({ paymentDueOn: inDays(-3) });
      const today = await booking({ paymentDueOn: inDays(0) });

      const { items, counts } = await read();

      expect(items.map((item) => item.dealId)).toEqual([overdue.id, today.id, soon.id]);
      expect(items.every((item) => item.kind === 'payment_due')).toBe(true);
      expect(counts.payment_due).toBe(3);
      expect(items[2]!.paymentDueOn).toBe(inDays(2));
    });

    it('not when it is further away', async () => {
      await booking({ paymentDueOn: inDays(3) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('without a due date — after the same days at the booking', async () => {
      const old = await booking({
        paymentDueOn: null,
        stageChangedAt: ago(3 * DAY),
        touchedAt: ago(HOUR),
      });

      const { items } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'payment_due',
        dealId: old.id,
        paymentDueOn: null,
        since: ago(3 * DAY).toISOString(),
      });
    });

    it('not yet without a due date when the booking is recent', async () => {
      await booking({ paymentDueOn: null, stageChangedAt: ago(DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('not when the deal has left the booking', async () => {
      await world.deal('paid', [], { paymentDueOn: inDays(0) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('not when a lead of the deal is already paid (reopened at the booking)', async () => {
      await world.deal('booked', ['paid'], { paymentDueOn: inDays(0) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('reads a booking with a live lead', async () => {
      await world.deal('booked', ['booked'], { paymentDueOn: inDays(0) });

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });
  });

  describe('the order of the cases', () => {
    it('is by priority, and from the oldest within one', async () => {
      const handed = await chat({ mode: 'human', modeChangedAt: ago(5 * HOUR) });
      const waiting = await waitingChat({
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR),
      });
      const deal = await stuck('discovery');
      const due = await world.deal('booked', [], { paymentDueOn: inDays(-1) });

      const { items } = await read();

      expect(items.map((item) => item.kind)).toEqual<TodayKind[]>([
        'handed_over',
        'customer_waiting',
        'deal_stuck',
        'payment_due',
      ]);
      expect(items[0]!.conversationId).toBe(handed.id);
      expect(items[1]!.conversationId).toBe(waiting.id);
      expect(items[2]!.dealId).toBe(deal.id);
      expect(items[3]!.dealId).toBe(due.id);
    });
  });

  describe('one case for a deal', () => {
    it('is the senior case: a waiting customer over a stuck deal', async () => {
      const deal = await stuck('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      await updateDeal(deal.id, { stageChangedAt: ago(21 * DAY) });

      const { items, counts, total } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: 'customer_waiting', dealId: deal.id });
      expect(total).toBe(1);
      expect(counts).toEqual({
        customer_waiting: 1,
        handed_over: 0,
        reminder: 0,
        deal_stuck: 0,
        payment_due: 0,
      });
    });

    it('is the payment of a booking over its stuck deal, in the place of the stuck one (stage 10, part 103)', async () => {
      const due = await stuck('booked', { paymentDueOn: inDays(-12) });
      const other = await stuck('discovery', {
        stageChangedAt: ago(10 * DAY),
        touchedAt: ago(10 * DAY),
      });

      const { items, counts } = await read();

      expect(items.map((item) => item.dealId)).toEqual([due.id, other.id]);
      expect(items[0]).toMatchObject({ kind: 'payment_due', paymentDueOn: inDays(-12) });
      expect(counts).toMatchObject({ payment_due: 1, deal_stuck: 1 });
    });

    it('for two conversations of a customer, the older of the two', async () => {
      const deal = await world.deal('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      const [second] = await world.db
        .insert(conversations)
        .values({
          customerId: deal.customerId,
          channel: 'instagram',
          mode: 'human',
          lastCustomerMessageAt: ago(3 * HOUR),
          lastMessageAt: ago(3 * HOUR),
        })
        .returning({ id: conversations.id });

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ dealId: deal.id, conversationId: second!.id });
      expect(counts.customer_waiting).toBe(1);
    });

    it('for a conversation both waiting and handed over, says the customer waits', async () => {
      const conversation = await waitingChat({ modeChangedAt: ago(5 * HOUR) });

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        dealId: null,
      });
      expect(counts).toMatchObject({ customer_waiting: 1, handed_over: 0 });
    });

    it('for a conversation both waiting and handed over, counts from the longer wait', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(3 * HOUR),
        lastCustomerMessageAt: ago(MINUTE),
        lastMessageAt: ago(MINUTE),
      });

      const { items } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
      });
    });
  });

  describe('whose cases', () => {
    it("shows a manager's own and nobody's by default, everything on request", async () => {
      const mine = await stuck('lead', { assignedManagerId: world.manager.manager.id });
      const nobody = await stuck('lead');
      const theirs = await stuck('lead', { assignedManagerId: world.admin.manager.id });

      const own = await read();
      expect(new Set(own.items.map((item) => item.dealId))).toEqual(new Set([mine.id, nobody.id]));
      expect(own.counts.deal_stuck).toBe(2);

      const all = await read('?scope=all');
      expect(new Set(all.items.map((item) => item.dealId))).toEqual(
        new Set([mine.id, nobody.id, theirs.id]),
      );
      expect(all.total).toBe(3);
    });

    it('takes the holder of the customer (stage 10, part 57)', async () => {
      const deal = await stuck('lead', { assignedManagerId: world.admin.manager.id });

      await expect(read()).resolves.toMatchObject({ total: 0 });

      await expect(read('?scope=all')).resolves.toMatchObject({
        items: [{ dealId: deal.id, assignedManager: { id: world.admin.manager.id } }],
      });
    });

    it('takes a switched-off holder of a deal for nobody, and the deal stays named after them', async () => {
      const gone = await signIn(world.app, { role: 'manager' });
      const deal = await stuck('lead', { assignedManagerId: gone.manager.id });
      await world.db
        .update(managers)
        .set({ active: false })
        .where(eq(managers.id, gone.manager.id));

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        dealId: deal.id,
        assignedManager: { id: gone.manager.id },
      });
    });

    it('takes a switched-off holder of a customer with a conversation for nobody', async () => {
      const gone = await signIn(world.app, { role: 'manager' });
      await waitingChat({ assignedManagerId: gone.manager.id });
      await world.db
        .update(managers)
        .set({ active: false })
        .where(eq(managers.id, gone.manager.id));

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('takes the holder of the customer for a conversation', async () => {
      await waitingChat({ assignedManagerId: world.admin.manager.id });

      await expect(read()).resolves.toMatchObject({ total: 0 });
      await expect(read('?scope=all')).resolves.toMatchObject({ total: 1 });
    });
  });

  describe('which deal a case leads to', () => {
    it('is none yet: the conversation', async () => {
      const conversation = await waitingChat();

      const { items } = await read();

      expect(items[0]).toMatchObject({
        dealId: null,
        stage: null,
        conversationId: conversation.id,
        channel: 'whatsapp',
        customer: { name: 'Айгуль', erasedAt: null },
      });
    });

    it('is the open deal of the customer', async () => {
      const deal = await world.deal('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });

      await expect(read()).resolves.toMatchObject({
        items: [{ dealId: deal.id, stage: 'lead' }],
      });
    });

    it('is the closed one in the quiet term, the newest of them', async () => {
      const conversation = await waitingChat();
      const closed = (createdAt: Date) => ({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage: 'returned' as const,
        factsSince: createdAt,
        stageChangedAt: createdAt,
        touchedAt: createdAt,
        closedAt: createdAt,
        createdAt,
      });
      await world.db.insert(deals).values(closed(ago(40 * DAY)));
      const [newest] = await world.db
        .insert(deals)
        .values(closed(ago(20 * DAY)))
        .returning({ id: deals.id });

      await expect(read()).resolves.toMatchObject({
        items: [{ dealId: newest!.id, stage: 'returned' }],
      });
    });

    it('prefers the open deal to a closed one', async () => {
      const deal = await world.deal('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      await world.db.insert(deals).values({
        customerId: deal.customerId,
        conversationId: deal.conversation.id,
        stage: 'returned',
        factsSince: ago(HOUR),
        stageChangedAt: ago(HOUR),
        touchedAt: ago(HOUR),
        closedAt: ago(MINUTE),
        createdAt: ago(MINUTE),
      });

      await expect(read()).resolves.toMatchObject({ items: [{ dealId: deal.id }] });
    });
  });

  describe('erased customers', () => {
    const erase = async (customerId: string) => {
      await world.db
        .update(customers)
        .set({ erasedAt: new Date() })
        .where(eq(customers.id, customerId));
    };

    it('leave every source', async () => {
      await erase((await waitingChat()).customerId);
      await erase((await chat({ attention: 'ai_failed', attentionAt: ago(HOUR) })).customerId);
      await erase((await chat({ mode: 'human', modeChangedAt: ago(HOUR) })).customerId);
      await erase((await stuck('lead')).customerId);
      await erase((await world.deal('booked', [], { paymentDueOn: inDays(0) })).customerId);

      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('customers in the archive (stage 10, part 103)', () => {
    const archive = async (customerId: string) => {
      await world.db
        .update(customers)
        .set({ archivedAt: ago(HOUR) })
        .where(eq(customers.id, customerId));
    };

    it('leave every source', async () => {
      await archive((await waitingChat()).customerId);
      await archive((await chat({ attention: 'ai_failed', attentionAt: ago(HOUR) })).customerId);
      await archive((await chat({ mode: 'human', modeChangedAt: ago(HOUR) })).customerId);
      await archive((await stuck('lead')).customerId);
      await archive((await world.deal('booked', [], { paymentDueOn: inDays(0) })).customerId);
      // Stage 10, part 107: a manager's follow-up instead of the reminder of the deal.
      const reminded = await world.deal('lead');
      await world.db.insert(followUps).values({
        customerId: reminded.customerId,
        dealId: reminded.id,
        dueOn: inDays(-1),
        reason: 'manager',
        author: 'manager',
        note: 'Перезвонить',
      });
      expect((await read('?scope=all')).total).toBe(1);
      await archive(reminded.customerId);

      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('the limit', () => {
    it('gives the first 200 and counts all of them', async () => {
      await world.pool.query(`
        WITH seed AS (
          SELECT i, uuidv7() AS customer_id FROM generate_series(1, 205) i
        ), made AS (
          INSERT INTO customers (id, name) SELECT customer_id, 'Клиент' FROM seed
        )
        INSERT INTO conversations
          (customer_id, channel, mode, last_customer_message_at, last_message_at)
        SELECT customer_id, 'whatsapp', 'human',
               now() - i * interval '1 minute', now() - i * interval '1 minute'
        FROM seed
      `);

      const { items, counts, total } = await read();

      expect(items).toHaveLength(200);
      expect(total).toBe(205);
      expect(counts.customer_waiting).toBe(205);
    });
  });

  describe('what a manager did to a case of a bot question or a handover (stage 10, part 103)', () => {
    const aiSaid = (conversationId: string, occurredAt: Date) =>
      world.db.insert(messages).values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'передам менеджеру',
        occurredAt,
        status: 'sent',
      });
    /** The customer asked, the bot noted a question for the manager and said it would pass it on. */
    const asked = async () => {
      const conversation = await chat({
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR - MINUTE),
      });
      await said(conversation.id, 'customer', ago(2 * HOUR));
      await systemNote(
        conversation.id,
        ago(2 * HOUR - 30_000),
        aiQuestionText('Есть ли аквапарк?'),
      );
      await aiSaid(conversation.id, ago(2 * HOUR - MINUTE));
      return conversation;
    };

    it('«Взять» without an answer leaves the customer in the queue as «Передан менеджеру»', async () => {
      const conversation = await asked();

      const taken = await world.call('POST', `/conversations/${conversation.id}/takeover`);

      expect(taken.statusCode).toBe(200);
      const { items } = await read('?scope=all');
      expect(items).toMatchObject([{ kind: 'handed_over', conversationId: conversation.id }]);
    });

    it("«Ответ не нужен» answers the question for good: the customer's next word, answered by the bot, is no case", async () => {
      const conversation = await asked();

      const closed = await world.call('POST', `/conversations/${conversation.id}/close`);

      expect(closed.statusCode).toBe(200);
      await said(conversation.id, 'customer', ago(10 * MINUTE));
      await aiSaid(conversation.id, ago(9 * MINUTE));
      await update(conversation.id, {
        status: 'open',
        lastCustomerMessageAt: ago(10 * MINUTE),
        lastMessageAt: ago(9 * MINUTE),
      });
      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });

    it('clearing «AI не отвечает этому клиенту» is no action on the handover of the AI', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(2 * HOUR),
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR - MINUTE),
      });
      await systemNote(
        conversation.id,
        ago(2 * HOUR),
        'AI передал диалог менеджеру: клиент просит менеджера.',
      );
      await systemNote(
        conversation.id,
        ago(HOUR),
        noteText({ reason: 'ai_on', managerId: null }, 'Анна'),
      );

      const { items } = await read('?scope=all');

      expect(items).toMatchObject([{ kind: 'handed_over', cause: 'handed_over' }]);
    });
  });
});
