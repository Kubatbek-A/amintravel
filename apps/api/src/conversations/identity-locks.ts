import { sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import type { Channel } from '../db/schema.js';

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
