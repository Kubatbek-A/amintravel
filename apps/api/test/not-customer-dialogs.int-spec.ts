import {
  CUSTOMER_MERGE_WORD,
  type ConversationSummary,
  ConversationSummarySchema,
  ConversationsResponseSchema,
  CustomerCardSchema,
  CustomerMergePreviewSchema,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customerNotes, customers } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms);

/*
 * «Диалоги» and a contact marked «Не клиент» (stage 10, part 106): the conversation stays and is
 * shown with the kind in the lists of every day; «Ждут менеджера» and «Без ответственного» leave it
 * out; «Не клиенты» shows them alone; «Вернуть AI» is refused. A merge keeps the mark only when both
 * records had it, and says so before and after.
 */
describe('«Диалоги» and a contact marked «Не клиент»', () => {
  let world: DealWorld;

  const ids = async (query: string) => {
    const response = await world.call('GET', `/conversations${query}`);
    expect(response.statusCode).toBe(200);
    return new Set(
      ConversationsResponseSchema.parse(response.json()).conversations.map((item) => item.id),
    );
  };
  /** A conversation with a message an hour ago; `values` — of the conversation. */
  const chat = async (values: Partial<typeof conversations.$inferInsert> = {}) => {
    const conversation = await world.fixtures.conversation({ name: 'Контакт' });
    await world.db
      .update(conversations)
      .set({ lastMessageAt: ago(HOUR), lastCustomerMessageAt: ago(HOUR), ...values })
      .where(eq(conversations.id, conversation.id));
    return conversation;
  };
  const markAs = (customerId: string, kind: 'partner' | 'spam') =>
    world.db
      .update(customers)
      .set({ notCustomer: kind, notCustomerAt: new Date() })
      .where(eq(customers.id, customerId));

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('shows the conversation with its kind; «Ждут менеджера», «Без ответственного» leave it out, «Не клиенты» shows it alone', async () => {
    // Each: a mark of the AI for a manager, and a conversation of a manager nobody answered.
    const customerWaits = await chat({ attention: 'late_message', attentionAt: ago(HOUR) });
    const customerHanded = await chat({ mode: 'human' });
    const strangerWaits = await chat({ attention: 'late_message', attentionAt: ago(HOUR) });
    const strangerHanded = await chat({ mode: 'human' });
    await markAs(strangerWaits.customerId, 'spam');
    await markAs(strangerHanded.customerId, 'partner');

    expect(await ids('?filter=open')).toEqual(
      new Set([customerWaits.id, customerHanded.id, strangerWaits.id, strangerHanded.id]),
    );
    expect(await ids('?filter=attention')).toEqual(new Set([customerWaits.id]));
    expect(await ids('?filter=unheld')).toEqual(new Set([customerHanded.id]));
    expect(await ids('?filter=not_customers')).toEqual(
      new Set([strangerWaits.id, strangerHanded.id]),
    );

    const one = async (id: string): Promise<ConversationSummary> =>
      ConversationSummarySchema.parse((await world.call('GET', `/conversations/${id}`)).json());
    expect((await one(strangerHanded.id)).notCustomer).toBe('partner');
    expect((await one(strangerHanded.id)).aiAnswersOnReturn).toBe(false);
    expect((await one(customerHanded.id)).notCustomer).toBeNull();
  });

  it('refuses «Вернуть AI» with its own code', async () => {
    const stranger = await chat({ mode: 'human' });
    await markAs(stranger.customerId, 'spam');

    const response = await world.call('POST', `/conversations/${stranger.id}/return-to-ai`);

    expect(response.statusCode).toBe(409);
    expect(world.codeOf(response)).toBe('CONVERSATION_NOT_CUSTOMER');
  });

  it('merges: the mark stays when both had it, goes with a warning and a note when one had it', async () => {
    const merge = async (survivorId: string, otherId: string) => {
      const preview = CustomerMergePreviewSchema.parse(
        (
          await world.call('GET', `/customers/${survivorId}/merge-preview?otherId=${otherId}`, {
            as: world.admin,
          })
        ).json(),
      );
      const done = await world.call('POST', `/customers/${survivorId}/merge`, {
        as: world.admin,
        body: { otherId, confirm: CUSTOMER_MERGE_WORD },
      });
      expect(done.statusCode).toBe(200);
      const card = CustomerCardSchema.parse(
        (await world.call('GET', `/customers/${survivorId}`)).json(),
      );
      const notes = await world.db
        .select({ text: customerNotes.text })
        .from(customerNotes)
        .where(eq(customerNotes.customerId, survivorId));
      return { preview, card, notes: notes.map((row) => row.text) };
    };
    const whatsapp = () => world.fixtures.conversation({ name: 'Иван' });
    const instagram = () => world.fixtures.conversation({ name: 'Иван', channel: 'instagram' });

    // Both marked: the record that stays keeps its own.
    const a = await whatsapp();
    const b = await instagram();
    await markAs(a.customerId, 'partner');
    await markAs(b.customerId, 'spam');
    const both = await merge(a.customerId, b.customerId);
    expect(both.preview.notCustomerDropped).toBe(false);
    expect(both.card.notCustomer).toMatchObject({ kind: 'partner' });

    // Only the record that stays was marked: the record is a customer, the history and the note tell.
    const c = await whatsapp();
    const d = await instagram();
    await markAs(c.customerId, 'partner');
    const survivorMarked = await merge(c.customerId, d.customerId);
    expect(survivorMarked.preview.notCustomerDropped).toBe(true);
    expect(survivorMarked.card.notCustomer).toBeNull();
    expect(survivorMarked.card.changes[0]).toMatchObject({
      field: 'notCustomer',
      before: 'partner',
      after: null,
    });
    expect(survivorMarked.notes).toEqual([
      'При объединении с другой записью не перенесено: отметка «Не клиент» (партнёр или поставщик) — у другой записи её не было.',
    ]);

    // Only the other was marked: the record stays a customer.
    const e = await whatsapp();
    const f = await instagram();
    await markAs(f.customerId, 'spam');
    const otherMarked = await merge(e.customerId, f.customerId);
    expect(otherMarked.preview.notCustomerDropped).toBe(true);
    expect(otherMarked.card.notCustomer).toBeNull();
    expect(otherMarked.notes).toEqual([
      'При объединении с другой записью не перенесено: отметка «Не клиент» (спам) — у этой записи её не было.',
    ]);
  });
});
