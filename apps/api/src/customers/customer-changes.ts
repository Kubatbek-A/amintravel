import { CUSTOMER_CHANGES_MAX, type CustomerChangeView } from '@amin/contracts';
import { desc, eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { type CustomerChangeField, customerChanges, managers } from '../db/schema.js';

/** One entry of the history of a customer, before it is written. */
export interface CustomerChange {
  field: CustomerChangeField;
  before: string | null;
  after: string | null;
}

/** A list of values as the history keeps it: joined by `, `; empty — null. */
export const listText = (values: readonly string[]): string | null =>
  values.length === 0 ? null : values.join(', ');

/** A mark as the history keeps it. */
export const markText = (value: boolean): string => (value ? 'true' : 'false');

/** The change of one value, or nothing when it is the same. */
export function changeOf(
  field: CustomerChangeField,
  before: string | null,
  after: string | null,
): CustomerChange[] {
  return before === after ? [] : [{ field, before, after }];
}

/**
 * Writes the entries of the history (stage 10, part 46; task 3, item 4), in the transaction of the
 * change itself: a change is never without its entry. `managerId` — who; null for the system.
 */
export async function recordChanges(
  tx: Tx,
  customerId: string,
  managerId: string | null,
  changes: readonly CustomerChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await tx
    .insert(customerChanges)
    .values(changes.map((change) => ({ customerId, managerId, ...change })));
}

/** The latest entries of the history, newest first. */
export async function changesOf(db: Db, customerId: string): Promise<CustomerChangeView[]> {
  const rows = await db
    .select({
      id: customerChanges.id,
      at: customerChanges.at,
      field: customerChanges.field,
      before: customerChanges.before,
      after: customerChanges.after,
      managerId: managers.id,
      managerName: managers.name,
    })
    .from(customerChanges)
    .leftJoin(managers, eq(managers.id, customerChanges.managerId))
    .where(eq(customerChanges.customerId, customerId))
    .orderBy(desc(customerChanges.at), desc(customerChanges.id))
    .limit(CUSTOMER_CHANGES_MAX);
  return rows.map((row) => ({
    id: row.id,
    at: row.at.toISOString(),
    manager:
      row.managerId === null || row.managerName === null
        ? null
        : { id: row.managerId, name: row.managerName },
    field: row.field,
    before: row.before,
    after: row.after,
  }));
}
