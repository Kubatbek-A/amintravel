import * as z from 'zod';
import { PROMPT_CONTENT_MAX, PROMPT_KEYS } from './prompts.js';

/*
 * The check of the AI from the admin panel (stage 10, part 10): the test dialogues of `ai-eval`
 * run as a job of the worker, their outcome kept in `ai_eval_runs`. Administrators only.
 */

/** The way of a run: waits, runs, is over (`done`), failed, or stopped at its ceiling. */
export const EVAL_RUN_STATUSES = ['queued', 'running', 'done', 'failed', 'stopped'] as const;
export type EvalRunStatus = (typeof EVAL_RUN_STATUSES)[number];

/** The ceiling of a run's spending unless one is given, in dollars (the command's default). */
export const EVAL_RUN_DEFAULT_BUDGET_USD = 2;
/** The lowest ceiling a run from the panel may be given, in dollars. */
export const EVAL_RUN_MIN_BUDGET_USD = 0.0001;
/** The highest ceiling a run from the panel may be given, in dollars. */
export const EVAL_RUN_MAX_BUDGET_USD = 10;
/** The runs kept: the older ones go when a new one is made. */
export const EVAL_RUNS_KEPT = 50;
/** The panel asks for a run under way this often. */
export const EVAL_RUN_POLL_MS = 3_000;
/**
 * A run left `queued` or `running` longer — a worker stopped under it — reads as `failed` with
 * `timeout` and holds no new run back; its job expires then too (`ai.eval-run`).
 */
export const EVAL_RUN_WAIT_MS = 2 * 60 * 60_000;
/** The longest text of a customer's message or of a reply a run keeps of a step with a violation. */
export const EVAL_RUN_TEXT_MAX = 600;
/** The longest first message of a dialogue in the list of the dialogues. */
export const EVAL_SCENARIO_FIRST_MAX = 160;
/** The longest id of a dialogue. */
export const EVAL_SCENARIO_ID_MAX = 80;

/** The codes of the checks of a turn (EVAL_VIOLATIONS of the API; a test checks the two agree). */
export const EVAL_VIOLATION_CODES = [
  'price_not_from_tool',
  'offer_not_shown',
  'search_missing',
  'search_unexpected',
  'lead_missing',
  'lead_unexpected',
  'price_accepted_for_customer',
  'lead_unknown_offer',
  'handoff_missing',
  'handoff_unexpected',
  'variants_missing',
  'variants_unexpected',
  'list_missing',
  'list_numbers',
  'list_links',
  'link_in_reply',
  'knowledge_missing',
  'knowledge_miss',
  // Stage 10, part 90: find_facts not called, not answering as needed; the source named.
  'facts_missing',
  'facts_miss',
  'source_named',
  // Stage 10, part 93: the list not as asked, not said; the airline of another place kept.
  'difference_silent',
  'filter_carried',
  'date_unknown',
  'consent_unanswered',
  // Stage 10, part 95: the reply talks of a file the system did not read.
  'attachment_told',
  // Stage 10, part 97: the kind of the rest asked or not; the excursion tours listed, their program
  // read; a date passed named.
  'rest_kind_missing',
  'rest_kind_unexpected',
  'excursions_missing',
  'excursion_details_missing',
  'past_date_named',
  // Stage 10, part 100: the excursion tours sent before the dates asked; a file promised that
  // did not go.
  'excursion_dates_missing',
  'file_promised',
  // Stage 10, part 102: the customer's dates without a departure, the nearest not sent at once.
  'nearest_not_sent',
  'fact_missing',
  'said_forbidden',
  'language',
  'reply_too_long',
  'hotel_info_missing',
  'room_photos_missing',
  // Stage 10, part 71: send_hotel_photos not called with the kind or the category asked.
  'photo_kind_missing',
  'style_lines',
  'markup_in_reply',
  'hotel_search_missing',
  'destinations_missing',
  'new_year_missed',
  'departure_not_told',
  'choice_missing',
  'choice_unexpected',
  'list_choice',
  'label_in_reply',
  'direction_missing',
  'direction_unexpected',
  'departure_missing',
  'budget_missing',
  'budget_unexpected',
  'budget_asked',
  'levels_missing',
  'dates_misread',
  'occasion_misread',
  'occasion_not_told',
  'question_repeated',
  'child_ages_misread',
  'lead_phone',
  'handoff_phone',
  'kyrgyz_letters',
  'latin_in_reply',
  'bookish_kyrgyz',
  'long_dash',
  'turn_failed',
] as const;
export type EvalViolationCode = (typeof EVAL_VIOLATION_CODES)[number];

/** The draft of a prompt a run goes with in place of its active text; no version is made. */
export const EvalRunPromptSchema = z.strictObject({
  key: z.enum(PROMPT_KEYS),
  content: z
    .string()
    .max(PROMPT_CONTENT_MAX)
    .refine((text) => text.trim() !== '', 'The draft is empty'),
});
export type EvalRunPrompt = z.infer<typeof EvalRunPromptSchema>;

/** Body of `POST /api/eval-runs`: the dialogues (none — the whole set), the ceiling, a draft. */
export const EvalRunStartSchema = z.strictObject({
  scenarios: z
    .array(z.string().min(1).max(EVAL_SCENARIO_ID_MAX))
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'A dialogue is named twice')
    .default([]),
  budgetUsd: z
    .number()
    .min(EVAL_RUN_MIN_BUDGET_USD)
    .max(EVAL_RUN_MAX_BUDGET_USD)
    .default(EVAL_RUN_DEFAULT_BUDGET_USD),
  prompt: EvalRunPromptSchema.optional(),
});
export type EvalRunStart = z.output<typeof EvalRunStartSchema>;
export type EvalRunStartInput = z.input<typeof EvalRunStartSchema>;

/** A step of a dialogue with a violation: its short texts (the dialogues are made up). */
export const EvalRunStepSchema = z.object({
  /** The step of the dialogue, from 1. */
  step: z.int(),
  violations: z.array(z.string()),
  /** What the customer wrote (or said, or the photo), cut at EVAL_RUN_TEXT_MAX. */
  customer: z.string(),
  /** The reply of the AI, cut at EVAL_RUN_TEXT_MAX. */
  reply: z.string(),
});
export type EvalRunStep = z.infer<typeof EvalRunStepSchema>;

/** One dialogue of a run. */
export const EvalRunScenarioSchema = z.object({
  id: z.string(),
  /** Run to its end without a violation or a failure. */
  clean: z.boolean(),
  violations: z.array(z.string()),
  /** The code of the pass that gave no reply (`refusal`, `model_timeout`, …); null — none. */
  failure: z.string().nullable(),
  /** Not run, or not to its end: the ceiling was reached. */
  skipped: z.boolean(),
  costUsd: z.number(),
  turns: z.int(),
  steps: z.array(EvalRunStepSchema),
});
export type EvalRunScenario = z.infer<typeof EvalRunScenarioSchema>;

/** Response of `GET /api/eval-runs/:id`. */
export const EvalRunSchema = z.object({
  id: z.uuid(),
  status: z.enum(EVAL_RUN_STATUSES),
  /** The name of the administrator who started it; null — the account is gone. */
  startedBy: z.string().nullable(),
  /** The dialogues asked for; empty — the whole set. */
  scenarioIds: z.array(z.string()),
  budgetUsd: z.number(),
  /** The key of the prompt whose draft the run went with; null — the active prompts. */
  draftKey: z.enum(PROMPT_KEYS).nullable(),
  model: z.string().nullable(),
  effort: z.string().nullable(),
  /** The dialogues of the run. */
  total: z.int(),
  /** The dialogues over so far. */
  done: z.int(),
  /** The clean ones, once the run is over; null before. */
  clean: z.int().nullable(),
  costUsd: z.number(),
  /** Why it failed: a code (`internal`, `cancelled`, `timeout`), never a text. */
  error: z.string().nullable(),
  results: z.array(EvalRunScenarioSchema),
  createdAt: z.iso.datetime({ offset: true }),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type EvalRun = z.infer<typeof EvalRunSchema>;

/** A run in the list: without its dialogues. */
export const EvalRunSummarySchema = EvalRunSchema.omit({ results: true });
export type EvalRunSummary = z.infer<typeof EvalRunSummarySchema>;

/** Response of `GET /api/eval-runs`: the kept runs, newest first. */
export const EvalRunListSchema = z.object({ runs: z.array(EvalRunSummarySchema) });
export type EvalRunList = z.infer<typeof EvalRunListSchema>;

/** Response of `POST /api/eval-runs` (202). */
export const EvalRunStartedSchema = z.object({ id: z.uuid(), status: z.literal('queued') });
export type EvalRunStarted = z.infer<typeof EvalRunStartedSchema>;

/** A dialogue of the set as the panel lists it. */
export const EvalScenarioInfoSchema = z.object({
  id: z.string(),
  language: z.string(),
  channel: z.enum(['whatsapp', 'instagram']),
  steps: z.int(),
  /** The first message of the customer, cut at EVAL_SCENARIO_FIRST_MAX. */
  first: z.string(),
});
export type EvalScenarioInfo = z.infer<typeof EvalScenarioInfoSchema>;

/** Response of `GET /api/eval-runs/scenarios`. */
export const EvalScenarioListSchema = z.object({ scenarios: z.array(EvalScenarioInfoSchema) });
export type EvalScenarioList = z.infer<typeof EvalScenarioListSchema>;

export const EvalRunErrorCode = {
  /** 409: a run is under way (younger than EVAL_RUN_WAIT_MS). */
  busy: 'EVAL_RUN_BUSY',
  /** 400: a dialogue asked for is not in the set. */
  unknownScenario: 'EVAL_RUN_UNKNOWN_SCENARIO',
} as const;
