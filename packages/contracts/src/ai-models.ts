import * as z from 'zod';

/*
 * The models the AI may use (stage 4: OpenAI, the owner's decision of 2026-10-12), with their
 * prices and what a request to each may ask. The list is code, not a setting: a new model is a
 * release, after its prices and its features are read from OpenAI's own pages
 * (developers.openai.com/api/docs/pricing, /api/docs/models and /api/docs/models/<id>; the five
 * models below checked 2026-12-01, stage 10, part 48). The setting `ai.model` picks one of these;
 * `GET /api/models` shows them in the «AI» section.
 */

/** The values of `reasoning.effort` of the Responses API, from the least to the most. */
export const AI_EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

/** US dollars per million tokens. */
export interface AiModelPrices {
  /** Input that is neither read from the cache nor written to it. */
  readonly input: number;
  /** Input read from the cache of the prompt. */
  readonly cachedInput: number;
  /** Input written to the cache of the prompt (kept 30 minutes). */
  readonly cacheWrite: number;
  /** Output, the reasoning's included. */
  readonly output: number;
}

export interface AiModel {
  /** The model's id in a request. */
  readonly id: string;
  /** Its name in the admin panel. */
  readonly name: string;
  /** What a request of up to `longContextTokens` of input costs. */
  readonly prices: AiModelPrices;
  /** A request with more input than this costs `longContextPrices`, all of it. */
  readonly longContextTokens: number;
  readonly longContextPrices: AiModelPrices;
  /** The values of `reasoning.effort` it takes, and the one it uses when none is given. */
  readonly efforts: readonly AiEffort[];
  readonly defaultEffort: AiEffort;
  /** Tokens of input and output together one request may have. */
  readonly contextWindow: number;
  /** The most output one request may give, the reasoning's included. */
  readonly maxOutputTokens: number;
}

/**
 * What OpenAI charges for a request of more input than the threshold, for all of it: the input and
 * the cache, read and written, twice; the output one and a half times. The rule of the page of
 * every model below and the table of long context of /pricing (checked 2026-12-01). Until stage
 * 10, part 48 the output was doubled too; the costs `ai_runs` keep were counted when each run was
 * made and stay as they were.
 */
const longContext = (prices: AiModelPrices): AiModelPrices => ({
  input: prices.input * 2,
  cachedInput: prices.cachedInput * 2,
  cacheWrite: prices.cacheWrite * 2,
  output: prices.output * 1.5,
});

/** Every value of `reasoning.effort`; the models of the Sol and Astra lines have no `none`. */
const ALL_EFFORTS = AI_EFFORTS;
const NO_NONE = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

const LUNA_PRICES: AiModelPrices = {
  input: 0.1,
  cachedInput: 0.01,
  // 1.25 times the input, the rule of the guide to prompt caching for GPT-5.6 and later; on the
  // model's page and in /pricing since (checked 2026-12-01).
  cacheWrite: 0.125,
  output: 0.5,
};
const TERRA_PRICES: AiModelPrices = { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 };
/** gpt-6.1-sol and gpt-6.2-sol cost the same. */
const SOL_PRICES: AiModelPrices = { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 };
const ASTRA_PRICES: AiModelPrices = { input: 8, cachedInput: 0.4, cacheWrite: 10, output: 40 };

/**
 * Every model the AI may use, the default first, then from the cheapest (stage 10, part 48; the
 * prices, the window and the efforts from OpenAI's pages, checked 2026-12-01):
 * - `gpt-6-luna` — the cheapest, for frequent narrow tasks: the default (the owner's decision);
 * - `gpt-6.1-terra` — the middle step, 10 times Luna;
 * - `gpt-6.1-sol` — 20 times Luna; kept, the runs of `ai_runs` name it;
 * - `gpt-6.2-sol` — the newer Sol at the same price;
 * - `gpt-6.2-astra` — the strongest, 80 times Luna: to compare once on the test conversations, not
 *   for the bot.
 * Which one the bot runs on is the owner's decision after a comparison on the test conversations.
 */
export const AI_MODELS = [
  {
    id: 'gpt-6-luna',
    name: 'GPT-6 Luna',
    prices: LUNA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(LUNA_PRICES),
    efforts: ALL_EFFORTS,
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.1-terra',
    name: 'GPT-6.1 Terra',
    prices: TERRA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(TERRA_PRICES),
    efforts: ALL_EFFORTS,
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.1-sol',
    name: 'GPT-6.1 Sol',
    prices: SOL_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(SOL_PRICES),
    // No `none`: this model always reasons.
    efforts: NO_NONE,
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.2-sol',
    name: 'GPT-6.2 Sol',
    prices: SOL_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(SOL_PRICES),
    // The API refuses `none` (the model's page).
    efforts: NO_NONE,
    // Not on the model's page nor in the guide to reasoning: the default of `reasoning.effort` in
    // the reference of the Responses API, `"medium"` (checked 2026-12-01).
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.2-astra',
    name: 'GPT-6.2 Astra',
    prices: ASTRA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(ASTRA_PRICES),
    // The API refuses `none` (the model's page).
    efforts: NO_NONE,
    // As gpt-6.2-sol's: the reference of the Responses API, not the model's page.
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
] as const satisfies readonly AiModel[];

export type AiModelId = (typeof AI_MODELS)[number]['id'];
/** The ids of AI_MODELS, in its order: the choices of the setting `ai.model`. */
export const AI_MODEL_IDS = AI_MODELS.map((model) => model.id) as [AiModelId, ...AiModelId[]];
export const DEFAULT_AI_MODEL: AiModelId = 'gpt-6-luna';

/** The model of an id; undefined for one the code does not have. */
export function aiModel(id: string): AiModel | undefined {
  return AI_MODELS.find((model) => model.id === id);
}

/**
 * The effort a request to `model` asks for when the setting says `effort`: the same, when the model
 * takes it; otherwise the nearest larger one it takes (the Sols and Astra have no `none`: `low`);
 * its own default when it takes none of them.
 */
export function effortFor(model: AiModel, effort: AiEffort): AiEffort {
  const from = AI_EFFORTS.indexOf(effort);
  return (
    AI_EFFORTS.slice(from).find((candidate) => model.efforts.includes(candidate)) ??
    model.defaultEffort
  );
}

/** The tokens of one response, as its `usage` counts them. */
export interface AiUsage {
  /** All the input: what was read from the cache and written to it included. */
  inputTokens: number;
  /** Of the input, read from the cache (`input_tokens_details.cached_tokens`). */
  cacheReadTokens: number;
  /** Of the input, written to the cache (`input_tokens_details.cache_write_tokens`). */
  cacheWriteTokens: number;
  /** All the output, the reasoning included. */
  outputTokens: number;
}

/** Dollars are kept to this many decimals (`ai_runs.cost_usd`). */
export const AI_COST_FRACTION_DIGITS = 8;

/**
 * What one response cost, in US dollars, rounded to AI_COST_FRACTION_DIGITS decimals. Counted per
 * response, not per run: the long-context price applies to a request of more input than the
 * model's threshold, and to all of that request.
 */
export function aiCostUsd(model: AiModel, usage: AiUsage): number {
  const prices =
    usage.inputTokens > model.longContextTokens ? model.longContextPrices : model.prices;
  const plainInput = Math.max(
    0,
    usage.inputTokens - usage.cacheReadTokens - usage.cacheWriteTokens,
  );
  const cost =
    (plainInput * prices.input +
      usage.cacheReadTokens * prices.cachedInput +
      usage.cacheWriteTokens * prices.cacheWrite +
      usage.outputTokens * prices.output) /
    1_000_000;
  const scale = 10 ** AI_COST_FRACTION_DIGITS;
  return Math.round(cost * scale) / scale;
}

const AiModelPricesSchema = z.object({
  input: z.number(),
  cachedInput: z.number(),
  cacheWrite: z.number(),
  output: z.number(),
});

/** A model as the «AI» section shows it. */
export const AiModelViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  prices: AiModelPricesSchema,
  longContextTokens: z.int(),
  longContextPrices: AiModelPricesSchema,
  efforts: z.array(z.enum(AI_EFFORTS)),
  defaultEffort: z.enum(AI_EFFORTS),
  contextWindow: z.int(),
  maxOutputTokens: z.int(),
});
export type AiModelView = z.infer<typeof AiModelViewSchema>;

/** Response of `GET /api/models`: every model of AI_MODELS, in its order, and the default one. */
export const AiModelListResponseSchema = z.object({
  models: z.array(AiModelViewSchema),
  defaultModel: z.string(),
});
export type AiModelListResponse = z.infer<typeof AiModelListResponseSchema>;
