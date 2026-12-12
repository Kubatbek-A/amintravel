import * as z from 'zod';

/*
 * The test chat of the «AI» section (stage 6, part 5b): an administrator writes as a customer, and
 * the same turn of the AI that answers customers answers here — over a history the panel keeps and
 * sends back with every turn, never over a customer, a conversation or a lead. Administrators only.
 */

/** Characters of one message of the test, at most (the history of a turn cuts a message at 2 000). */
export const TEST_CHAT_TEXT_MAX = 4_000;
/** Messages of the test the panel sends with a turn, at most (`ai.contextMessages` reads 100 at most). */
export const TEST_CHAT_MESSAGES_MAX = 100;
/** Offers shown in a test the panel carries, at most. */
export const TEST_CHAT_SHOWN_MAX = 50;
/** How often the panel asks about a turn under way. */
export const TEST_CHAT_POLL_MS = 1_000;
/**
 * How long a turn may stay unfinished: a turn `queued` or `running` longer is read as `failed`
 * with `timeout` (a worker killed under it), and stops holding the administrator's one turn at a
 * time. Not less than `TEST_CHAT_DEADLINE_MS` (8 min) and the job `ai.test-turn` (600 s), stage 10,
 * part 40.
 */
export const TEST_CHAT_WAIT_MS = 10 * 60_000;

/** Who wrote a message of the test: the administrator as the customer, or the AI. */
export const TEST_CHAT_AUTHORS = ['customer', 'ai'] as const;
export type TestChatAuthor = (typeof TEST_CHAT_AUTHORS)[number];

/** One message of the test. `voice` — the customer's message is a voice message with this transcript. */
export const TestChatMessageSchema = z.strictObject({
  author: z.enum(TEST_CHAT_AUTHORS),
  text: z.string().min(1).max(TEST_CHAT_TEXT_MAX),
  voice: z.boolean().default(false),
});
export type TestChatMessage = z.infer<typeof TestChatMessageSchema>;

/** An offer the test was shown, under its number of the test (the customer sees its place in its list, `№2`): the offer's id of `offers`. */
export const TestChatShownSchema = z.strictObject({
  number: z.int().min(1),
  offerId: z.uuid(),
});
export type TestChatShown = z.infer<typeof TestChatShownSchema>;

/**
 * Body of `POST /api/test-chat/turns`: the whole history of the test, oldest first, ending with the
 * customer's message the turn answers, and the offers shown so far (the `shown` of the last turn).
 */
export const TestChatRequestSchema = z
  .strictObject({
    messages: z.array(TestChatMessageSchema).min(1).max(TEST_CHAT_MESSAGES_MAX),
    shown: z.array(TestChatShownSchema).max(TEST_CHAT_SHOWN_MAX).default([]),
  })
  .refine((request) => request.messages.at(-1)?.author === 'customer', {
    message: "The last message must be the customer's",
    path: ['messages'],
  })
  .refine(
    (request) => new Set(request.shown.map((shown) => shown.number)).size === request.shown.length,
    { message: 'The numbers of the offers shown must differ', path: ['shown'] },
  );
export type TestChatRequest = z.infer<typeof TestChatRequestSchema>;
/** What the panel sends: the defaults may be left out. */
export type TestChatRequestInput = z.input<typeof TestChatRequestSchema>;

export const TEST_CHAT_TURN_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type TestChatTurnStatus = (typeof TEST_CHAT_TURN_STATUSES)[number];

/** The reasons of `handoff_to_human` (HANDOFF_TOPICS of the API; a test checks the two agree). */
export const TEST_CHAT_HANDOFF_TOPICS = [
  'customer_asked',
  'cannot_help',
  'complaint',
  'suppliers_failed',
  'other',
] as const;
export type TestChatHandoffTopic = (typeof TEST_CHAT_HANDOFF_TOPICS)[number];

/**
 * One call of a tool in the turn, in short: its name, how it ended, and `summary` by the tool —
 * `search_tours`: `status`, `found`, `partial`, `offers` (`№1`, …); `get_search_options`: the
 * counts of the lists; `get_offer_details`: `offer`, `hotel`, `described`; `search_knowledge_base`:
 * `status`, `titles`; `create_lead`: `simulated`, `status`, `offer`, `customerName`, `newPrice`;
 * `handoff_to_human`: `simulated`, `topic`; a failed call: `error` (and `field`).
 */
export const TestChatToolSchema = z.object({
  step: z.int().min(1),
  name: z.string(),
  status: z.enum(['ok', 'error']),
  error: z.string().nullable(),
  durationMs: z.int().min(0),
  summary: z.record(z.string(), z.unknown()),
});
export type TestChatTool = z.infer<typeof TestChatToolSchema>;

/** What the AI would have done with the conversation after its reply: nothing was done. */
export const TestChatHandoffSchema = z.discriminatedUnion('reason', [
  z.object({
    reason: z.literal('lead'),
    offer: z.string(),
    customerName: z.string(),
    /** A lead on this offer was «made» earlier in the turn: `exists`. */
    again: z.boolean(),
  }),
  z.object({
    reason: z.literal('asked'),
    topic: z.enum(TEST_CHAT_HANDOFF_TOPICS),
    summary: z.string(),
  }),
]);
export type TestChatHandoff = z.infer<typeof TestChatHandoffSchema>;

/**
 * A message the customer would get of the turn, in the order of the channel (stage 10, part 100;
 * the owner: «можно ли проверять через тестовый чат … Чтобы также работало»): a text as WhatsApp
 * takes it (its marks `*жирный*`, `_курсив_`), a photo or a document at the address of its file.
 * Nothing is sent.
 */
export const TestChatSentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({ kind: z.literal('image'), url: z.string(), fileName: z.string() }),
  z.object({
    kind: z.literal('document'),
    url: z.string(),
    fileName: z.string(),
    caption: z.string().nullable(),
  }),
]);
export type TestChatSent = z.infer<typeof TestChatSentSchema>;

/** What the turn did: the model, the prompts, the requests, the tokens, the cost, the tools. */
export const TestChatReportSchema = z.object({
  model: z.string(),
  effort: z.string(),
  /** The version of each prompt the requests were built from, by key. */
  promptVersions: z.record(z.string(), z.int()),
  /** Requests to the model. */
  steps: z.int().min(0),
  inputTokens: z.int().min(0),
  cacheReadTokens: z.int().min(0),
  cacheWriteTokens: z.int().min(0),
  outputTokens: z.int().min(0),
  reasoningTokens: z.int().min(0),
  /** US dollars, by the prices of the model at the time. */
  costUsd: z.number().min(0),
  durationMs: z.int().min(0),
  /** The language the turn read from the customer's messages; null when they told none. */
  language: z.enum(['ru', 'ky']).nullable(),
  tools: z.array(TestChatToolSchema),
  handoff: TestChatHandoffSchema.nullable(),
  /**
   * The messages of a reply as the customer gets them in WhatsApp (stage 10, part 100); none — a
   * failed turn, or a turn before it: the panel shows `reply`.
   */
  messages: z.array(TestChatSentSchema).optional(),
});
export type TestChatReport = z.infer<typeof TestChatReportSchema>;

/**
 * Response of `GET /api/test-chat/turns/:id`: the turn as it stands. `done` — `reply` and
 * `report`; `failed` — `error` (the code of the pass: `model_unavailable`, `budget`, `timeout`, …)
 * and the `report` of what was done before it failed, when a request was made; `shown` — the
 * offers shown after the turn, to send with the next one.
 */
export const TestChatTurnSchema = z.object({
  id: z.uuid(),
  status: z.enum(TEST_CHAT_TURN_STATUSES),
  reply: z.string().nullable(),
  error: z.string().nullable(),
  report: TestChatReportSchema.nullable(),
  shown: z.array(TestChatShownSchema),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type TestChatTurn = z.infer<typeof TestChatTurnSchema>;

/** Response of `POST /api/test-chat/turns` (202): the turn is queued. */
export const TestChatStartedSchema = z.object({ id: z.uuid(), status: z.literal('queued') });
export type TestChatStarted = z.infer<typeof TestChatStartedSchema>;

/** `code` values of ApiError the test chat answers with. */
export const TestChatErrorCode = {
  /** 409: a turn of this administrator is still under way (younger than TEST_CHAT_WAIT_MS). */
  busy: 'TEST_CHAT_BUSY',
} as const;
