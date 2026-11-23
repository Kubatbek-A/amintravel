import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { type Channel, customerIdentities, customers } from '../db/schema.js';

/**
 * What became of a number the customer wrote in the dialogue (stage 10, part 26: with a lead;
 * part 28: at a handoff to a manager without one): `kept` — the customer has it now (written to an
 * empty `customers.phone`, or the very number they had); `shared` — another customer has it (their
 * number, or a WhatsApp number of theirs): not written, the customers never merged (spec, section
 * 4: an administrator merges); `other` — the customer has another number (the channel's, or one
 * kept before): never replaced; `erased` — an administrator erased the customer's data: nothing
 * written.
 */
export type WrittenPhoneOutcome = 'kept' | 'shared' | 'other' | 'erased';

/** The customer's number in the channel of the conversation (WhatsApp); null — none (Instagram, a LID). */
export async function channelPhoneOf(
  tx: Tx,
  customerId: string,
  channel: Channel,
): Promise<string | null> {
  const [identity] = await tx
    .select({ phone: customerIdentities.externalId })
    .from(customerIdentities)
    .where(
      and(
        eq(customerIdentities.customerId, customerId),
        eq(customerIdentities.channel, channel),
        eq(customerIdentities.kind, 'phone'),
      ),
    )
    .orderBy(asc(customerIdentities.createdAt))
    .limit(1);
  return identity?.phone ?? null;
}

/**
 * Writes `written` (stored form, normalizePhoneNumber) to the customer, unless another customer has
 * it already (their number, or a WhatsApp number of theirs). Only an empty `customers.phone` is
 * written: a number the customer has is never replaced. The caller holds the customer's row
 * (`FOR NO KEY UPDATE`) and has found no number of theirs. The number goes to no log.
 */
export async function keepWrittenPhone(
  tx: Tx,
  customerId: string,
  written: string,
): Promise<'kept' | 'shared'> {
  const shared =
    (
      await tx
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.phone, written), ne(customers.id, customerId)))
        .limit(1)
    ).length > 0 ||
    (
      await tx
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.kind, 'phone'),
            eq(customerIdentities.externalId, written),
            ne(customerIdentities.customerId, customerId),
          ),
        )
        .limit(1)
    ).length > 0;
  if (shared) return 'shared';
  await tx
    .update(customers)
    .set({ phone: written, updatedAt: sql`now()` })
    .where(and(eq(customers.id, customerId), isNull(customers.phone)));
  return 'kept';
}
