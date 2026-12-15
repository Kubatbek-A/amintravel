import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { conversations, customers, followUpEvents, followUps } from '../db/schema.js';
import { openDealOf } from './follow-ups-store.js';

/** What the bot sets: the reason, the day the code worked out, «примерно», its words for the manager. */
export interface BotFollowUp {
  reason: 'thinking' | 'will_write';
  dueOn: string;
  approx: boolean;
  note: string | null;
}

/**
 * The follow-up the bot sets on the customer of the conversation (stage 10, part 107): a customer
 * has one open of the bot's at most («Думает», «Обещал написать», «Молчит») — a new one takes its
 * place, its words stay when it brings none; a manager's stays beside it. With the open deal of the
 * customer, whoever holds them writes (`assignee_id` empty). None for a customer erased or «Не
 * клиент». An entry of the history in the bot's name.
 */
export async function setBotFollowUp(
  db: Db,
  conversationId: string,
  input: BotFollowUp,
): Promise<'set' | 'changed' | 'none'> {
  return db.transaction(async (tx) => {
    const [customer] = await tx
      .select({
        id: customers.id,
        erasedAt: customers.erasedAt,
        notCustomer: customers.notCustomer,
      })
      .from(conversations)
      .innerJoin(customers, eq(customers.id, conversations.customerId))
      .where(eq(conversations.id, conversationId))
      .for('key share', { of: customers });
    if (customer === undefined || customer.erasedAt !== null || customer.notCustomer !== null) {
      return 'none' as const;
    }
    const [open] = await tx
      .select()
      .from(followUps)
      .where(
        and(
          eq(followUps.customerId, customer.id),
          isNull(followUps.doneAt),
          eq(followUps.author, 'bot'),
          inArray(followUps.reason, ['thinking', 'will_write', 'silent']),
        ),
      )
      .orderBy(asc(followUps.dueOn), asc(followUps.id))
      .limit(1)
      .for('update');
    if (open !== undefined) {
      await tx
        .update(followUps)
        .set({
          dueOn: input.dueOn,
          reason: input.reason,
          approx: input.approx,
          note: input.note ?? open.note,
          sinceAt: sql`now()`,
        })
        .where(eq(followUps.id, open.id));
      await tx.insert(followUpEvents).values({
        followUpId: open.id,
        customerId: customer.id,
        kind: 'changed',
        actor: 'bot',
        reason: input.reason,
        dueOn: input.dueOn,
        fromDueOn: open.dueOn === input.dueOn ? null : open.dueOn,
      });
      return 'changed' as const;
    }
    const [made] = await tx
      .insert(followUps)
      .values({
        customerId: customer.id,
        dealId: await openDealOf(tx, customer.id),
        dueOn: input.dueOn,
        reason: input.reason,
        approx: input.approx,
        note: input.note,
        author: 'bot',
      })
      .returning({ id: followUps.id });
    await tx.insert(followUpEvents).values({
      followUpId: made!.id,
      customerId: customer.id,
      kind: 'created',
      actor: 'bot',
      reason: input.reason,
      dueOn: input.dueOn,
    });
    return 'set' as const;
  });
}
