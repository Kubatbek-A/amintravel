import { DEAL_STAGES, type DealLostReason, type DealStage, type LeadStatus } from '@amin/contracts';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import {
  conversations,
  customers,
  type DealRow,
  dealEvents,
  deals,
  leadEvents,
  leads,
  type NewDeal,
  offers,
} from '../db/schema.js';
import { LEAD_CHECK_IN, LEAD_NIGHTS, LEAD_PRICE, LEAD_RESORT } from '../leads/lead-fields.js';
import { type DealDetails, detailsOf } from './deal-facts.js';

/*
 * A deal and its leads stay together (the spec of the CRM, section 5.6): the two tables as pure
 * functions, and the steps every transaction of a manager shares. The order of the locks of all of
 * them is the job's and the erasure's: the customer `FOR KEY SHARE` (waits for an erasure, does not
 * stop a reply of the AI), the deal `FOR UPDATE`, the leads of the deal. Nothing here locks or
 * writes a conversation or the row of a customer.
 */

export type NewDealEvent = typeof dealEvents.$inferInsert;

/** A stage a manager sets; `lost` goes through closing with a reason. */
export type SettableStage = Exclude<DealStage, 'lost'>;

/** A lead of the deal as the rules need it. */
export interface LeadOfDeal {
  id: string;
  status: LeadStatus;
  assignedManagerId: string | null;
  /** Null for a lead by hand without them (stage 10, part 46). */
  checkIn: string | null;
  nights: number | null;
  resortName: string;
  /** The sum a manager wrote, the rechecked price or the price found; null when none. */
  price: number | null;
  currency: string;
}

export const isClosedStage = (stage: DealStage): boolean =>
  stage === 'returned' || stage === 'lost';

/** The main lead (section 4.1) of rows newest first: the newest paid, else the newest not cancelled. */
export function mainOf<T extends { status: LeadStatus }>(rows: readonly T[]): T | undefined {
  return (
    rows.find((row) => row.status === 'paid') ?? rows.find((row) => row.status !== 'cancelled')
  );
}

/** The first table of 5.6: what a stage set by a manager makes of the main lead; null — nothing. */
export function mainLeadStatusFor(stage: DealStage, current: LeadStatus): LeadStatus | null {
  switch (stage) {
    case 'lead':
      return current === 'booked' || current === 'paid' ? 'in_progress' : null;
    case 'booked':
      return current === 'booked' ? null : 'booked';
    case 'paid':
    case 'in_trip':
    case 'returned':
      return current === 'paid' ? null : 'paid';
    default:
      return null;
  }
}

/** The second table of 5.6: the stage a new status of the main lead asks for; null — none. */
export function stageForLeadStatus(status: LeadStatus, stage: DealStage): SettableStage | null {
  switch (status) {
    case 'booked':
      return stage === 'booked' ? null : 'booked';
    case 'paid':
      return DEAL_STAGES.indexOf(stage as (typeof DEAL_STAGES)[number]) <
        DEAL_STAGES.indexOf('paid')
        ? 'paid'
        : null;
    case 'new':
    case 'in_progress':
      return stage === 'booked' || stage === 'paid' ? 'lead' : null;
    case 'cancelled':
      return null;
  }
}

export type LeadStatusPlan =
  { kind: 'none' } | { kind: 'stage'; stage: SettableStage } | { kind: 'lost' };

/**
 * What a change of a lead's status does to its open deal (5.6). `before` — the leads of the deal,
 * newest first. A cancelled lead is judged as it was (it is never main after it); any other status
 * as it will be, and a lead that stops being main hands the stage to the new main one, unless that
 * one is paid: a payment makes a lead main, and a paid lead elsewhere keeps the stage. While another
 * lead is still booked, the stage does not fall from booked to lead, and from paid it falls to booked.
 */
export function planOfLeadStatus(
  before: readonly LeadOfDeal[],
  leadId: string,
  status: LeadStatus,
  stage: DealStage,
): LeadStatusPlan {
  const after = before.map((row) => (row.id === leadId ? { ...row, status } : row));
  if (status === 'cancelled') {
    if (mainOf(before)?.id !== leadId) return { kind: 'none' };
    return after.some((row) => row.status !== 'cancelled') ? { kind: 'none' } : { kind: 'lost' };
  }
  const main = mainOf(after);
  const wasMain = mainOf(before)?.id === leadId;
  // Stopped being main: the stage follows the lead that is main now, unless that one is paid.
  if (main === undefined || (main.id !== leadId && (!wasMain || main.status === 'paid'))) {
    return { kind: 'none' };
  }
  const next = stageForLeadStatus(main.status, stage);
  if (next === null) {
    return { kind: 'none' };
  }
  // A live booking of another lead keeps the deal booked, or brings a paid one down to booked:
  // its payment term is still running.
  if (next === 'lead' && after.some((row) => row.id !== main.id && row.status === 'booked')) {
    return stage === 'paid' ? { kind: 'stage', stage: 'booked' } : { kind: 'none' };
  }
  return { kind: 'stage', stage: next };
}

/** What the deal should say again after its leads changed (5.3); empty when a manager edited it. */
export function recomputedDetails(deal: DealRow, rows: readonly LeadOfDeal[]): Partial<NewDeal> {
  const main = mainOf(rows);
  if (deal.detailsByManager || main === undefined) return {};
  const current: DealDetails = {
    destination: deal.destination,
    tripFrom: deal.tripFrom,
    tripTo: deal.tripTo,
    amount: deal.amount,
    currency: deal.currency,
  };
  const next = detailsOf(current, null, {
    checkIn: main.checkIn,
    nights: main.nights,
    resortName: main.resortName,
    price: main.price,
    currency: main.currency,
  });
  const values: Partial<NewDeal> = {};
  if (next.destination !== current.destination) values.destination = next.destination;
  if (next.tripFrom !== current.tripFrom) values.tripFrom = next.tripFrom;
  if (next.tripTo !== current.tripTo) values.tripTo = next.tripTo;
  if (next.amount !== current.amount) values.amount = next.amount;
  if (next.currency !== current.currency) values.currency = next.currency;
  return values;
}

/** The columns of a stage a manager set (section 5.4): the job leaves the stage alone from now. */
export function stageValues(stage: SettableStage, at: Date): Partial<NewDeal> {
  return {
    stage,
    stageSource: 'manager',
    stageChangedAt: at,
    factsSince: at,
    closedAt: stage === 'returned' ? at : null,
  };
}

/** The columns of a deal closed as lost. `from` — its open stage. */
export function lostValues(
  from: SettableStage,
  reason: DealLostReason,
  comment: string | null,
  at: Date,
): Partial<NewDeal> {
  return {
    stage: 'lost',
    stageSource: 'manager',
    stageChangedAt: at,
    factsSince: at,
    lostReason: reason,
    lostComment: comment,
    lostFromStage: from,
    closedAt: at,
  };
}

/**
 * The customer `FOR KEY SHARE`: waits for an erasure (`FOR UPDATE`) and sees its `erased_at`, and
 * does not stop a reply of the AI, which locks its conversation and then writes this row.
 */
export async function lockCustomer(tx: Tx, customerId: string) {
  const [customer] = await tx
    .select({ erasedAt: customers.erasedAt })
    .from(customers)
    .where(eq(customers.id, customerId))
    .for('key share');
  return customer;
}

/** How many merges of one customer a lock can wait through: a chain, not a loop. */
const MERGES_WAITED_FOR = 3;

/**
 * The customer and then the deal. Undefined when either is gone. A merge (part 9) gives the deal
 * to another customer and deletes the one this waited for: a customer gone means reading the
 * deal's customer again, not «no such deal». A customer locked here cannot be merged away.
 */
export async function lockDeal(
  tx: Tx,
  dealId: string,
): Promise<{ deal: DealRow; erased: boolean } | undefined> {
  for (let attempt = 0; attempt <= MERGES_WAITED_FOR; attempt += 1) {
    const [seen] = await tx
      .select({ customerId: deals.customerId })
      .from(deals)
      .where(eq(deals.id, dealId));
    if (seen === undefined) return undefined;
    const customer = await lockCustomer(tx, seen.customerId);
    if (customer === undefined) continue;
    const [deal] = await tx.select().from(deals).where(eq(deals.id, dealId)).for('update');
    return deal === undefined ? undefined : { deal, erased: customer.erasedAt !== null };
  }
  return undefined;
}

/** The customer of a conversation, locked as `lockCustomer` does, through a merge too. */
export async function lockCustomerOfConversation(tx: Tx, conversationId: string) {
  for (let attempt = 0; attempt <= MERGES_WAITED_FOR; attempt += 1) {
    const [conversation] = await tx
      .select({ customerId: conversations.customerId, channel: conversations.channel })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    if (conversation === undefined) return undefined;
    const customer = await lockCustomer(tx, conversation.customerId);
    if (customer !== undefined) return { ...conversation, erasedAt: customer.erasedAt };
  }
  return undefined;
}

/** The leads of a locked deal, newest first, each locked in that order. */
export function leadsOfDeal(tx: Tx, dealId: string): Promise<LeadOfDeal[]> {
  return tx
    .select({
      id: leads.id,
      status: leads.status,
      assignedManagerId: leads.assignedManagerId,
      checkIn: LEAD_CHECK_IN,
      nights: LEAD_NIGHTS,
      resortName: LEAD_RESORT,
      price: LEAD_PRICE,
      currency: leads.currency,
    })
    .from(leads)
    .leftJoin(offers, eq(offers.id, leads.offerId))
    .where(eq(leads.dealId, dealId))
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .for('update', { of: leads });
}

/** A status a manager's action gave a lead, in its history; the lead is theirs if nobody held it. */
export async function setLeadStatus(
  tx: Tx,
  lead: LeadOfDeal,
  status: LeadStatus,
  managerId: string,
  assignTo: string = managerId,
): Promise<void> {
  await tx
    .update(leads)
    .set({
      status,
      ...(lead.assignedManagerId === null ? { assignedManagerId: assignTo } : {}),
    })
    .where(eq(leads.id, lead.id));
  await tx.insert(leadEvents).values({
    leadId: lead.id,
    managerId,
    fromStatus: lead.status,
    toStatus: status,
    comment: null,
  });
}

/** The first table of 5.6 applied: the main lead follows the stage. The leads as they are after. */
export async function moveMainLead(
  tx: Tx,
  rows: LeadOfDeal[],
  stage: DealStage,
  managerId: string,
  assignTo: string = managerId,
): Promise<LeadOfDeal[]> {
  const main = mainOf(rows);
  if (main === undefined) return rows;
  const status = mainLeadStatusFor(stage, main.status);
  if (status === null) return rows;
  await setLeadStatus(tx, main, status, managerId, assignTo);
  return rows.map((row) =>
    row.id === main.id
      ? { ...row, status, assignedManagerId: row.assignedManagerId ?? assignTo }
      : row,
  );
}

/** Lost (5.6): every living lead of the deal is cancelled; paid ones stay as they are. */
export async function cancelLivingLeads(
  tx: Tx,
  rows: readonly LeadOfDeal[],
  managerId: string,
): Promise<void> {
  for (const lead of rows) {
    if (lead.status === 'new' || lead.status === 'in_progress' || lead.status === 'booked') {
      await setLeadStatus(tx, lead, 'cancelled', managerId);
    }
  }
}

/**
 * The deal after a manager changed the status of its lead in the lead's card (the second table of
 * 5.6): moves or closes it, or only corrects its sum and dates. `after` — its leads as they are now.
 */
export async function followLeadStatus(
  tx: Tx,
  deal: DealRow,
  plan: LeadStatusPlan,
  after: readonly LeadOfDeal[],
  managerId: string,
  lost: { reason: DealLostReason; comment: string | null } | undefined,
): Promise<void> {
  if (deal.stage === 'lost') return;
  const at = new Date();
  const values = recomputedDetails(deal, after);
  const events: NewDealEvent[] = [];
  const base = { dealId: deal.id, at, actor: 'manager', managerId } as const;
  if (plan.kind === 'stage') {
    Object.assign(values, stageValues(plan.stage, at));
    events.push({
      ...base,
      kind: 'stage',
      fromStage: deal.stage,
      toStage: plan.stage,
      fact: 'lead_status',
    });
  }
  if (plan.kind === 'lost' && lost !== undefined) {
    Object.assign(values, lostValues(deal.stage, lost.reason, lost.comment, at));
    events.push({
      ...base,
      kind: 'lost',
      fromStage: deal.stage,
      toStage: 'lost',
      fact: 'lead_status',
      comment: lost.comment,
    });
  }
  if (events.length > 0) {
    values.touchedAt = at;
    if (deal.assignedManagerId === null) {
      values.assignedManagerId = managerId;
      events.push({ ...base, kind: 'assigned' });
    }
  }
  if (Object.keys(values).length === 0) return;
  await tx.update(deals).set(values).where(eq(deals.id, deal.id));
  if (events.length > 0) await tx.insert(dealEvents).values(events);
}

/** The source of a customer of Instagram, when empty: a statement after the commit of the deal. */
export async function noteInstagramSource(db: Db, customerId: string): Promise<void> {
  await db
    .update(customers)
    .set({ source: 'instagram' })
    .where(and(eq(customers.id, customerId), isNull(customers.source), isNull(customers.erasedAt)));
}
