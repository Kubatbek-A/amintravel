import { and, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { conversations, customers, leads, managers } from '../db/schema.js';
import { recordChanges } from './customer-changes.js';

/*
 * The holder of a customer — «Ответственный» (stage 10, part 57; task 10): one field of the
 * customer (`customers.manager_id`) that every conversation, lead and deal of the customer shows.
 * Every write of it is here, in the caller's transaction, with its entry of the history of the
 * customer (`manager`: the names before and after). Nobody is chosen automatically (the owner's
 * decision of 2026-12-07): a manager or an administrator takes the customer — «Взять себе», a reply
 * from the panel, a deal or a lead by hand — or changes the holder anywhere.
 *
 * Locks: the row of the customer is updated (FOR NO KEY UPDATE), which never waits for the
 * `FOR KEY SHARE` of `deal-links.ts`. A claim of a customer who has a holder matches no row and
 * locks nothing.
 */

/** A manager as the panel names them. */
export interface Holder {
  id: string;
  name: string;
}

/** The name of a manager for the history; null — nobody. */
async function nameOf(tx: Tx, managerId: string | null): Promise<string | null> {
  if (managerId === null) return null;
  const [row] = await tx
    .select({ name: managers.name })
    .from(managers)
    .where(eq(managers.id, managerId));
  return row?.name ?? null;
}

/** Whether a manager may hold customers: there and active. */
export async function isActiveHolder(tx: Tx, managerId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: managers.id })
    .from(managers)
    .where(and(eq(managers.id, managerId), eq(managers.active, true)))
    .for('key share');
  return row !== undefined;
}

/** The holder of a customer; null — nobody; undefined — no such customer. */
export async function holderOf(tx: Tx, customerId: string): Promise<Holder | null | undefined> {
  const [row] = await tx
    .select({ id: customers.id, holderId: managers.id, holderName: managers.name })
    .from(customers)
    .leftJoin(managers, eq(managers.id, customers.managerId))
    .where(eq(customers.id, customerId));
  if (row === undefined) return undefined;
  return row.holderId === null || row.holderName === null
    ? null
    : { id: row.holderId, name: row.holderName };
}

/**
 * The customer becomes `managerId`'s if nobody holds them (a reply from the panel, a deal or a lead
 * by hand, a manager taking a conversation). True when it was given now. An erased customer is
 * nobody's, and an account switched off takes none.
 */
export async function claimCustomer(
  tx: Tx,
  customerId: string,
  managerId: string,
): Promise<boolean> {
  const [given] = await tx
    .update(customers)
    .set({ managerId })
    .where(
      and(
        eq(customers.id, customerId),
        isNull(customers.managerId),
        isNull(customers.erasedAt),
        // Not for an account switched off (a reply that came with the switch-off).
        sql`exists (select 1 from ${managers} where ${managers.id} = ${managerId} and ${managers.active})`,
      ),
    )
    .returning({ id: customers.id });
  if (given === undefined) return false;
  await recordChanges(tx, customerId, managerId, [
    { field: 'manager', before: null, after: await nameOf(tx, managerId) },
  ]);
  return true;
}

/** claimCustomer for the customer of a conversation. */
export async function claimCustomerOfConversation(
  tx: Tx,
  conversationId: string,
  managerId: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ customerId: conversations.customerId })
    .from(conversations)
    .where(eq(conversations.id, conversationId));
  return row === undefined ? false : claimCustomer(tx, row.customerId, managerId);
}

/** claimCustomer for the customer of a lead. */
export async function claimCustomerOfLead(
  tx: Tx,
  leadId: string,
  managerId: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ customerId: leads.customerId })
    .from(leads)
    .where(eq(leads.id, leadId));
  return row === undefined ? false : claimCustomer(tx, row.customerId, managerId);
}

/** What a change of the holder did; `held` — another holder than the one expected (the first won). */
export type HolderChange =
  | { outcome: 'changed' | 'unchanged'; holder: Holder | null }
  | { outcome: 'held'; holder: Holder | null }
  | { outcome: 'missing' | 'manager_unknown' };

/**
 * Sets the holder (`next`, null — nobody), by `byManagerId` (null — the system). `expected` given
 * (the holder the manager saw, null — nobody): only while the customer still has that one, so two
 * managers pressing «Взять себе» at once — the first takes the customer, the second is told who
 * (`held`). A holder must be an active manager.
 */
export async function setHolder(
  tx: Tx,
  customerId: string,
  next: string | null,
  byManagerId: string | null,
  expected?: string | null,
): Promise<HolderChange> {
  const [row] = await tx
    .select({ managerId: customers.managerId })
    .from(customers)
    .where(eq(customers.id, customerId))
    .for('no key update');
  if (row === undefined) return { outcome: 'missing' };
  const current = row.managerId;
  if (expected !== undefined && current !== expected && current !== next) {
    return { outcome: 'held', holder: (await holderOf(tx, customerId)) ?? null };
  }
  if (current === next) {
    return { outcome: 'unchanged', holder: (await holderOf(tx, customerId)) ?? null };
  }
  if (next !== null && !(await isActiveHolder(tx, next))) return { outcome: 'manager_unknown' };
  await tx.update(customers).set({ managerId: next }).where(eq(customers.id, customerId));
  await recordChanges(tx, customerId, byManagerId, [
    { field: 'manager', before: await nameOf(tx, current), after: await nameOf(tx, next) },
  ]);
  return { outcome: 'changed', holder: (await holderOf(tx, customerId)) ?? null };
}

/**
 * An open conversation of a manager (`human`), the conversation `"v"`, that waits for one (stage 10,
 * part 103): no message of a manager went or goes after the customer's last word — one from the
 * phone counts too, so a customer the managers answer from the phone alone (no manager is known
 * there, nobody is given the customer) is not «Без ответственного» for ever; their next word is.
 */
export const HANDED_CONVERSATION = `"v"."status" = 'open' and "v"."mode" = 'human' and not exists (select 1 from "messages" "a" where "a"."conversation_id" = "v"."id" and "a"."author" = 'manager' and "a"."status" not in ('failed', 'cancelled') and "a"."occurred_at" >= coalesce("v"."last_customer_message_at", '-infinity'::timestamptz))`;

/**
 * The customers nobody holds who wait for a manager (task 10, item 5): a lead in work (new, in
 * progress, booked) or an open conversation of a manager that waits for one (HANDED_CONVERSATION).
 * Not erased, not archived, not marked «Не клиент» (stage 10, part 106). For a query that has the
 * row of the customer (`customers`); the subqueries name their own tables.
 */
export function waitsForHolder(): SQL {
  // Written out with the names of the tables: drizzle leaves them out of a query of one table,
  // and an unnamed `id` in a subquery is the subquery's own.
  return sql.raw(
    `("customers"."manager_id" is null and "customers"."erased_at" is null and "customers"."archived_at" is null and "customers"."not_customer" is null and (exists (select 1 from "leads" "l" where "l"."customer_id" = "customers"."id" and "l"."status" in ('new', 'in_progress', 'booked')) or "customers"."id" in (select "v"."customer_id" from "conversations" "v" where ${HANDED_CONVERSATION})))`,
  );
}
