import { inArray, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { type Channel, customerIdentities } from '../db/schema.js';

/** How a channel names a customer, as the locks of the identities take it. */
export interface LockedIdentity {
  channel: Channel;
  kind: string;
  externalId: string;
}

/**
 * Locks the identities until the end of the transaction: a transaction-level advisory lock on each
 * `<channel>:<kind>:<external id>`, in one order. The store of a message (ConversationsStore) and
 * the erasure of a customer (CustomerErasure, stage 6, part 4) take the same locks: two first
 * messages of a new contact make one customer, and a message of a customer being erased is stored
 * either before the erasure (and erased with the rest) or after it (and finds no customer).
 */
export async function lockIdentities(tx: Tx, identities: readonly LockedIdentity[]): Promise<void> {
  const keys = [
    ...new Set(
      identities.map((identity) => `${identity.channel}:${identity.kind}:${identity.externalId}`),
    ),
  ].sort();
  for (const key of keys) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }
}

/**
 * The identities of the customers, locked; read again until none is new: a message stored while the
 * first read waited may have given one of them an identity more. The merge of two customers and the
 * erasure of one (stage 8, part 9) take them so.
 */
export async function lockIdentitiesOfCustomers(
  tx: Tx,
  customerIds: readonly string[],
): Promise<void> {
  const locked = new Set<string>();
  for (;;) {
    const identities = await tx
      .select({
        channel: customerIdentities.channel,
        kind: customerIdentities.kind,
        externalId: customerIdentities.externalId,
      })
      .from(customerIdentities)
      .where(inArray(customerIdentities.customerId, [...customerIds]));
    const fresh = identities.filter(
      (identity) => !locked.has(`${identity.channel}:${identity.kind}:${identity.externalId}`),
    );
    if (fresh.length === 0) return;
    await lockIdentities(tx, fresh);
    for (const identity of fresh) {
      locked.add(`${identity.channel}:${identity.kind}:${identity.externalId}`);
    }
  }
}
