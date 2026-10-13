import * as z from 'zod';

/*
 * The trace of the AI's turn behind one of its replies (spec, sections 7, step 5, and 9: `GET
 * /messages/:id/trace`; stage 4, part 5): every pass of the turn with its model, tokens, time and
 * cost, and every call of a tool with what it was given and what it gave back, as the model saw
 * them. Every signed-in manager, of either role, opens it in the «Диалоги» section, as they read the
 * conversation itself. Nothing here comes from a supplier as it is: the tools give the model only
 * what our backend made of it (the owner's rule), and that is what was stored.
 */

/**
 * How a pass ended: `running` — it still runs; `replied` — its reply is queued; `superseded` — the
 * customer wrote meanwhile and the turn started over; `failed`; `interrupted` — the worker stopped
 * under it, or it was left behind. The API's table has the same list (a test checks the two agree).
 */
export const AI_RUN_STATUSES = [
  'running',
  'replied',
  'superseded',
  'failed',
  'interrupted',
] as const;
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

/** How a call of a tool ended: with its answer, or with an error code. */
export const TOOL_CALL_STATUSES = ['ok', 'error'] as const;
export type ToolCallStatus = (typeof TOOL_CALL_STATUSES)[number];

/** The latest passes of one turn a trace shows. */
export const AI_TRACE_RUNS_MAX = 10;
/** The calls of tools a trace shows at most (a pass makes at most `ai.maxToolSteps`, 12). */
export const AI_TRACE_CALLS_MAX = 200;
/**
 * Days the calls of tools are kept: `create_lead` is given the customer's name (the owner's
 * decision, stage 4 plan, question 6). The pass itself, with its counts, stays for good.
 */
export const TOOL_CALLS_KEPT_DAYS = 90;

const Iso = z.iso.datetime({ offset: true });

/** One call of a tool. */
export const AiToolCallViewSchema = z.object({
  id: z.uuid(),
  /** The request to the model that asked for it, from 1. */
  step: z.int().min(1),
  name: z.string(),
  /** The arguments the model gave, as it gave them. */
  input: z.record(z.string(), z.unknown()),
  /** What the tool answered the model; null when it failed before it had an answer. */
  output: z.record(z.string(), z.unknown()).nullable(),
  status: z.enum(TOOL_CALL_STATUSES),
  /** Why it failed: our code (`supplier_unavailable`, `bad_request: <field>`). */
  error: z.string().nullable(),
  durationMs: z.int().min(0),
  createdAt: Iso,
});
export type AiToolCallView = z.infer<typeof AiToolCallViewSchema>;

/** One pass of the turn. */
export const AiRunViewSchema = z.object({
  id: z.uuid(),
  status: z.enum(AI_RUN_STATUSES),
  model: z.string(),
  effort: z.string(),
  /** The version of each prompt the requests were built from, by key. */
  promptVersions: z.record(z.string(), z.int()),
  /** Requests to the model. */
  steps: z.int().min(0),
  /** All the input, what the cache gave and took included. */
  inputTokens: z.int().min(0),
  cacheReadTokens: z.int().min(0),
  cacheWriteTokens: z.int().min(0),
  /** All the output, the reasoning included. */
  outputTokens: z.int().min(0),
  reasoningTokens: z.int().min(0),
  /** US dollars, by the prices of the models at the time. */
  costUsd: z.number().min(0),
  /** From its start to its end; null while it runs. */
  durationMs: z.int().min(0).nullable(),
  /** Why it failed: a code, never a text of the model. */
  error: z.string().nullable(),
  createdAt: Iso,
  finishedAt: Iso.nullable(),
  /** This pass queued the reply the trace was asked for. */
  reply: z.boolean(),
  /** Its calls of tools were removed after TOOL_CALLS_KEPT_DAYS: only the counts are left. */
  toolCallsRemoved: z.boolean(),
  /** In the order they were made. */
  toolCalls: z.array(AiToolCallViewSchema),
});
export type AiRunView = z.infer<typeof AiRunViewSchema>;

/** Response of `GET /api/messages/:id/trace`: the passes of the turn, oldest first. */
export const AiTraceSchema = z.object({
  messageId: z.uuid(),
  conversationId: z.uuid(),
  runs: z.array(AiRunViewSchema),
});
export type AiTrace = z.infer<typeof AiTraceSchema>;
