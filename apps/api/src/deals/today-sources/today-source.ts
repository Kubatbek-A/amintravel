import type { TodayCause, TodayItem, TodayKind, TodayReminder, TodayScope } from '@amin/contracts';
import { type SQL, sql } from 'drizzle-orm';
import { managers } from '../../db/schema.js';

/** Who reads the queue: the manager and the scope they asked for. */
export interface TodayAudience {
  readonly scope: TodayScope;
  readonly managerId: string;
}

/** One case of the queue: without the names, which only the rows on screen need. */
export interface TodayRow {
  readonly kind: TodayKind;
  readonly since: Date;
  readonly conversationId: string | null;
  readonly customerId: string;
  readonly channel: TodayItem['channel'];
  /** The name of the number of WhatsApp of the conversation (stage 10, part 54). */
  readonly numberName?: string | null;
  readonly dealId: string | null;
  readonly stage: TodayItem['stage'];
  readonly assignedManagerId: string | null;
  readonly attention: TodayItem['attention'];
  /** Where the case comes from (stage 10, part 103); null for the cases of a deal. */
  readonly cause: TodayCause | null;
  /** `ai_question`: the words of the AI's note; null otherwise. */
  readonly question: string | null;
  readonly paymentDueOn: string | null;
  /**
   * The follow-up of the customer that is due (stage 10, part 107): of the case of the follow-up,
   * and of every case of the customer by withJunior.
   */
  readonly reminder: TodayReminder | null;
  /** The junior cases of the deal or customer, of ALSO_KINDS (stage 10, part 103). */
  readonly also?: readonly TodayKind[];
}

/**
 * One kind of case of the queue «Сегодня» (the spec of the CRM, section 6). The tasks of the next
 * stage are a new source and a new value in TODAY_KINDS, without changing the others.
 */
export interface TodaySource {
  readonly kind: TodayKind;
  /** Lower is earlier in the queue. */
  readonly rank: number;
  /** The cases, oldest first, at most `limit`. */
  items(audience: TodayAudience, limit: number): Promise<TodayRow[]>;
}

/** The order of the owner: the customer first, then a stuck deal, then a booking (question 6). */
export const TODAY_RANK: Record<TodayKind, number> = {
  customer_waiting: 1,
  handed_over: 1,
  // A manager's own «перезвонить» (stage 10, part 46): before a stuck deal of the same priority.
  reminder: 2,
  deal_stuck: 2,
  payment_due: 3,
};

/**
 * How long a case of a conversation lives (stage 10, part 103 — the owner: «а если диалог закончен
 * там так и будет так стоят ждет ответа??»): a word of the customer a manager left unanswered, a
 * conversation handed over and never answered, a reply that did not go, a note of the AI, a word
 * the AI will not answer. Past these days the case goes, and an open deal is «Застряли» by its own
 * thresholds (`crm.stuckDaysEarly`, `crm.stuckDaysLate` — shorter). The days of part 66.
 */
export const CASE_WINDOW_DAYS = 7;

/** A time within CASE_WINDOW_DAYS of now. */
export const withinWindow = (time: SQL): SQL =>
  sql`${time} > now() - make_interval(days => ${CASE_WINDOW_DAYS}::int)`;

/**
 * Which case of a deal shows when it has several (stage 10, part 103: an overdue payment of a
 * booking is «Оплата», not «Застряли»): the customer, a hand-over, a reminder, a payment, a stuck
 * deal. The place in the queue is the best priority of the cases of the deal.
 */
export const TODAY_SENIORITY: readonly TodayKind[] = [
  'customer_waiting',
  'handed_over',
  'reminder',
  'payment_due',
  'deal_stuck',
];

/**
 * The kinds a row of the CRM shows, counts and finds by their filter under its senior case too
 * (stage 10, part 103): a reminder, a payment.
 */
export const ALSO_KINDS: readonly TodayKind[] = ['reminder', 'payment_due'];

/** How many cases one source reads; the counters are true up to this. */
export const TODAY_SOURCE_LIMIT = 5_000;

/** Injects the sources: one line in the module adds a kind. */
export const TODAY_SOURCES = Symbol('TODAY_SOURCES');

/**
 * The condition of the scope, on the expression that names who holds the case. A switched-off
 * manager holds nothing any more: their cases are nobody's (stage 8, part 8), and the name stays
 * on the case until somebody takes it.
 */
export function inAudience(audience: TodayAudience, holder: SQL): SQL | undefined {
  if (audience.scope === 'all') return undefined;
  return sql`(${holder} = ${audience.managerId} or ${holder} is null or ${holder} in (select ${managers.id} from ${managers} where not ${managers.active}))`;
}
