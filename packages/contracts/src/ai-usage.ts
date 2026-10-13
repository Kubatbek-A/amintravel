import * as z from 'zod';
import { ERROR_LOG_MAX_PAGE_SIZE, ERROR_LOG_PAGE_SIZE, ErrorLogCursorSchema } from './error-log.js';
import { daysBetween } from './search.js';

/*
 * What the AI costs and how it fails (spec, sections 9 «AI», «Ошибки» and 15; stage 4, part 5):
 * administrators only. The cost of every pass of a turn is written when it is made, by the prices
 * of the models at the time (`ai_runs`, kept for good); days are Bishkek's.
 */

/** Days a request of the costs may span at most, and the days it spans when it names none. */
export const USAGE_MAX_DAYS = 92;
export const USAGE_DEFAULT_DAYS = 30;

/**
 * Query of `GET /api/usage`: the days from `from` to `to`, both included, by Bishkek time; both or
 * neither (the last USAGE_DEFAULT_DAYS days, today's included), at most USAGE_MAX_DAYS.
 */
export const UsageQuerySchema = z
  .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
  .refine((query) => (query.from === undefined) === (query.to === undefined), {
    message: 'Both from and to, or neither',
  })
  .refine(
    (query) =>
      query.from === undefined ||
      query.to === undefined ||
      (query.from <= query.to && daysBetween(query.from, query.to) + 1 <= USAGE_MAX_DAYS),
    { message: `From before to, at most ${USAGE_MAX_DAYS} days` },
  );
export type UsageQuery = z.infer<typeof UsageQuerySchema>;

/** The passes of one model on one day, and what they cost. */
export const UsageDaySchema = z.object({
  /** The day by Bishkek time, `YYYY-MM-DD`. */
  date: z.iso.date(),
  model: z.string(),
  runs: z.int().min(0),
  /** All the input, what the cache gave and took included. */
  inputTokens: z.int().min(0),
  cacheReadTokens: z.int().min(0),
  cacheWriteTokens: z.int().min(0),
  outputTokens: z.int().min(0),
  /** US dollars. */
  costUsd: z.number().min(0),
});
export type UsageDay = z.infer<typeof UsageDaySchema>;

/** Response of `GET /api/usage`: newest day first, the models of a day in the order of their ids. */
export const UsageResponseSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  days: z.array(UsageDaySchema),
  totalUsd: z.number().min(0),
});
export type UsageResponse = z.infer<typeof UsageResponseSchema>;

/**
 * Response of `GET /api/usage/today`: whether the AI answers, what it spent today against the
 * daily limit, and how many conversations wait for a manager because it could not start (no key
 * of the model on the server; the daily limit spent). The «AI» section shows it, and the frame
 * tells an administrator when the AI stopped.
 */
export const AiTodaySchema = z.object({
  date: z.iso.date(),
  enabled: z.boolean(),
  model: z.string(),
  effort: z.string(),
  spentUsd: z.number().min(0),
  dailyBudgetUsd: z.number().min(0),
  budgetSpent: z.boolean(),
  waiting: z.object({ noKey: z.int().min(0), budget: z.int().min(0) }),
});
export type AiToday = z.infer<typeof AiTodaySchema>;

/** Days the «Ошибки» section shows the failed passes of turns: the runs are kept for good. */
export const AI_FAILURES_DAYS = 30;

/** A failed pass of a turn (`run`), or a call of a tool that ended with an error (`tool`). */
export const AI_FAILURE_KINDS = ['run', 'tool'] as const;
export type AiFailureKind = (typeof AI_FAILURE_KINDS)[number];

/** Query of `GET /api/errors/ai`: newest first. */
export const AiFailuresQuerySchema = z.object({
  before: ErrorLogCursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(ERROR_LOG_MAX_PAGE_SIZE).default(ERROR_LOG_PAGE_SIZE),
});
export type AiFailuresQuery = z.infer<typeof AiFailuresQuerySchema>;

/** One failure of the AI: what failed, where, and its code — never a text of the model. */
export const AiFailureSchema = z.object({
  id: z.uuid(),
  kind: z.enum(AI_FAILURE_KINDS),
  conversationId: z.uuid(),
  /** The name the customer gave, if any: never their number. */
  customerName: z.string().nullable(),
  /** The model of the pass (`run`); the tool's name (`tool`). */
  model: z.string().nullable(),
  tool: z.string().nullable(),
  /** `model_unavailable`, `incomplete:max_output_tokens`, `supplier_unavailable`, … */
  code: z.string(),
  occurredAt: z.iso.datetime({ offset: true }),
});
export type AiFailure = z.infer<typeof AiFailureSchema>;

/** Response of `GET /api/errors/ai`. */
export const AiFailuresResponseSchema = z.object({
  failures: z.array(AiFailureSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type AiFailuresResponse = z.infer<typeof AiFailuresResponseSchema>;
