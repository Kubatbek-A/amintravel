import * as z from 'zod';
import { CONVERSATION_ATTENTIONS, CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';

const Iso = z.iso.datetime({ offset: true });

/**
 * The kinds of a case in the queue «Сегодня» (stage 8, part 7; the spec of the CRM, section 6), in
 * order within one priority. A new kind — a new source and a new value here.
 */
export const TODAY_KINDS = [
  'customer_waiting',
  'handed_over',
  'reminder',
  'deal_stuck',
  'payment_due',
] as const;
export type TodayKind = (typeof TODAY_KINDS)[number];

/** Whose cases the queue shows. */
export const TODAY_SCOPES = ['mine_or_none', 'all'] as const;
export type TodayScope = (typeof TODAY_SCOPES)[number];

/**
 * Why the AI could not answer: the marks of a conversation (`CONVERSATION_ATTENTIONS`), and what
 * only this queue tells — `ai_disabled` (`ai.enabled` is off), `ai_not_listed` (the contact is off
 * the rule of its channel). These two are not marks: a skipped turn leaves none (`ai-turns.ts`).
 */
export const TODAY_ATTENTIONS = [
  ...CONVERSATION_ATTENTIONS,
  'ai_disabled',
  'ai_not_listed',
] as const;
export type TodayAttention = (typeof TODAY_ATTENTIONS)[number];

/** The queue is worked from the top down, without paging. */
export const TODAY_ITEMS_MAX = 200;

/** Query of `GET /api/today`. */
export const TodayQuerySchema = z.object({
  scope: z.enum(TODAY_SCOPES).default('mine_or_none'),
  /** How many of the first cases to give (stage 9, part 2: «Показать ещё»), at most TODAY_ITEMS_MAX. */
  limit: z.coerce.number().int().min(1).max(TODAY_ITEMS_MAX).default(TODAY_ITEMS_MAX),
});
export type TodayQuery = z.infer<typeof TodayQuerySchema>;

export const TodayItemSchema = z.object({
  kind: z.enum(TODAY_KINDS),
  /** Since when the case waits; for a payment with a due date — the start of that day in Bishkek. */
  since: Iso,
  /** The deal of the customer; null when the job has not read the conversation yet. */
  dealId: z.uuid().nullable(),
  /** The conversation; null for a deal of a customer who has not written (stage 10, part 46). */
  conversationId: z.uuid().nullable(),
  customer: DealCustomerSchema,
  channel: z.enum(CONVERSATION_CHANNELS).nullable(),
  /** The name of the number of WhatsApp of the conversation (stage 10, part 54); null — none. */
  numberName: z.string().nullable().optional(),
  /** The stage of the deal; null when there is no deal yet. */
  stage: z.enum(DEAL_ALL_STAGES).nullable(),
  assignedManager: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** Why the AI could not answer, for `customer_waiting`. */
  attention: z.enum(TODAY_ATTENTIONS).nullable(),
  /** The due date of the payment, for `payment_due`. */
  paymentDueOn: z.iso.date().nullable(),
  /**
   * The reminder of the deal that is due (stage 10, part 46), whatever the kind of the case: a
   * manager's «перезвонить» shows on the case of its deal; null — none due.
   */
  reminder: z.object({ on: z.iso.date(), text: z.string() }).nullable(),
});
export type TodayItem = z.infer<typeof TodayItemSchema>;

/** Response of `GET /api/today`: the first TODAY_ITEMS_MAX cases, the counts of all of them. */
export const TodayResponseSchema = z.object({
  items: z.array(TodayItemSchema),
  counts: z.record(z.enum(TODAY_KINDS), z.int().min(0)),
  total: z.int().min(0),
});
export type TodayResponse = z.infer<typeof TodayResponseSchema>;
