import * as z from 'zod';
import { CONVERSATION_ATTENTIONS, CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';
import { FOLLOW_UP_REASONS } from './follow-ups.js';

const Iso = z.iso.datetime({ offset: true });

/**
 * The follow-up of the customer that is due (stage 10, part 107; before it — the reminder of the
 * deal of part 46, `on` and `text` alone): its day, its words (empty — none), and since the part
 * its id, why, «примерно», the time and since when.
 */
export const TodayReminderSchema = z.object({
  on: z.iso.date(),
  text: z.string(),
  id: z.uuid().optional(),
  reason: z.enum(FOLLOW_UP_REASONS).optional(),
  approx: z.boolean().optional(),
  time: z.string().nullable().optional(),
  setAt: Iso.optional(),
});
export type TodayReminder = z.infer<typeof TodayReminderSchema>;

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

/**
 * Where a case comes from (stage 10, part 103 — the owner: «про ждет ответа непонятно кто и кого»):
 * `customer_wrote` — a manager has the conversation and the customer's word is unanswered;
 * `ai_mark` — the AI could not answer, its mark (`attention`) says why; `ai_idle` — the customer
 * spoke last and the AI will not answer (it is off, the contact is off its rule, the word came too
 * late; `attention` says which); `ai_question` — the AI waits for a manager's answer to its note
 * (`question`); `reply_failed` — the answer the customer was given did not go; `handed_over` — the
 * AI handed the conversation over and no manager has answered; `ai_off` — it went to the managers
 * as the AI does not answer this customer, number or Instagram, and no manager has answered. Null
 * for the cases of a deal.
 */
export const TODAY_CAUSES = [
  'customer_wrote',
  'ai_mark',
  'ai_idle',
  'ai_question',
  'reply_failed',
  'handed_over',
  'ai_off',
] as const;
export type TodayCause = (typeof TODAY_CAUSES)[number];

/** The longest words of the AI's note a case gives (`question`), «…» included. */
export const TODAY_QUESTION_MAX = 120;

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
  /** Where the case comes from (stage 10, part 103); absent from an API before the part. */
  cause: z.enum(TODAY_CAUSES).nullable().optional(),
  /** `ai_question`: the words of the AI's note, at most TODAY_QUESTION_MAX; null — none. */
  question: z.string().nullable().optional(),
  /** The due date of the payment, for `payment_due`. */
  paymentDueOn: z.iso.date().nullable(),
  /**
   * The follow-up of the customer that is due (stage 10, part 107), whatever the kind of the case:
   * it shows on the case of its customer; null — none due.
   */
  reminder: TodayReminderSchema.nullable(),
});
export type TodayItem = z.infer<typeof TodayItemSchema>;

/** Response of `GET /api/today`: the first TODAY_ITEMS_MAX cases, the counts of all of them. */
export const TodayResponseSchema = z.object({
  items: z.array(TodayItemSchema),
  counts: z.record(z.enum(TODAY_KINDS), z.int().min(0)),
  total: z.int().min(0),
});
export type TodayResponse = z.infer<typeof TodayResponseSchema>;
