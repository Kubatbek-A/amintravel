import { describe, expect, it } from 'vitest';
import {
  AI_EFFORTS,
  AI_MODEL_IDS,
  AI_MODELS,
  type AiModel,
  aiCostUsd,
  aiModel,
  AiModelListResponseSchema,
  DEFAULT_AI_MODEL,
  effortFor,
} from './ai-models.js';

const model = (id: string): AiModel => {
  const found = aiModel(id);
  if (found === undefined) throw new Error(`no model ${id}`);
  return found;
};
const luna = model('gpt-6-luna');
const sol = model('gpt-6.1-sol');
const sol62 = model('gpt-6.2-sol');

describe('the models of the AI', () => {
  it('has the default model first, then the others from the cheapest (stage 10, part 48)', () => {
    expect(AI_MODEL_IDS).toEqual([
      'gpt-6-luna',
      'gpt-6.1-terra',
      'gpt-6.1-sol',
      'gpt-6.2-sol',
      'gpt-6.2-astra',
    ]);
    expect(DEFAULT_AI_MODEL).toBe('gpt-6-luna');
    expect(aiModel('claude-haiku-4-5')).toBeUndefined();
    expect(aiModel('gpt-6.2-luna')).toBeUndefined();
  });

  it('pins the prices of OpenAI per million tokens, short and long, as /pricing lists them', () => {
    // From developers.openai.com/api/docs/pricing (2026-12-01), the Standard tier, the cache
    // written for 30 minutes; a request of more than 272 000 tokens of input — the table of long
    // context. Changing one is a decision.
    expect(
      Object.fromEntries(AI_MODELS.map((each) => [each.id, [each.prices, each.longContextPrices]])),
    ).toEqual({
      'gpt-6-luna': [
        { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
        { input: 0.2, cachedInput: 0.02, cacheWrite: 0.25, output: 0.75 },
      ],
      'gpt-6.1-terra': [
        { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 },
        { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 7.5 },
      ],
      'gpt-6.1-sol': [
        { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
        { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
      ],
      'gpt-6.2-sol': [
        { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
        { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
      ],
      'gpt-6.2-astra': [
        { input: 8, cachedInput: 0.4, cacheWrite: 10, output: 40 },
        { input: 16, cachedInput: 0.8, cacheWrite: 20, output: 60 },
      ],
    });
  });

  it('prices a long request at twice the input and the cache and 1.5 times the output', () => {
    // The rule of the page of every model (2026-12-01): «2x input and cache rates and 1.5x output
    // for the full request».
    for (const each of AI_MODELS) {
      expect(each.longContextTokens).toBe(272_000);
      expect(each.longContextPrices).toEqual({
        input: each.prices.input * 2,
        cachedInput: each.prices.cachedInput * 2,
        cacheWrite: each.prices.cacheWrite * 2,
        output: each.prices.output * 1.5,
      });
    }
  });

  it('knows the window, the output and the efforts of reasoning each model takes', () => {
    expect(
      Object.fromEntries(AI_MODELS.map((each) => [each.id, [each.efforts, each.defaultEffort]])),
    ).toEqual({
      'gpt-6-luna': [AI_EFFORTS, 'medium'],
      'gpt-6.1-terra': [AI_EFFORTS, 'medium'],
      'gpt-6.1-sol': [['low', 'medium', 'high', 'xhigh', 'max'], 'medium'],
      'gpt-6.2-sol': [['low', 'medium', 'high', 'xhigh', 'max'], 'medium'],
      'gpt-6.2-astra': [['low', 'medium', 'high', 'xhigh', 'max'], 'medium'],
    });
    for (const each of AI_MODELS) {
      expect(each.efforts).toContain(each.defaultEffort);
      expect(each.contextWindow).toBe(1_050_000);
      expect(each.maxOutputTokens).toBe(128_000);
    }
  });

  it('asks a model for the effort set, or the nearest larger one it takes', () => {
    expect(effortFor(luna, 'none')).toBe('none');
    expect(effortFor(luna, 'low')).toBe('low');
    expect(effortFor(model('gpt-6.1-terra'), 'none')).toBe('none');
    // The models without `none`: the API refuses it, `low` is asked instead.
    for (const id of ['gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra']) {
      expect(effortFor(model(id), 'none')).toBe('low');
      expect(effortFor(model(id), 'high')).toBe('high');
      expect(effortFor(model(id), 'max')).toBe('max');
    }
  });

  it('counts what a response cost: the cache read and written at their prices', () => {
    // A turn without a search (stage 4 plan, section 8): 4 500 tokens read from the cache, 1 500
    // written to it, 600 out.
    const usage = {
      inputTokens: 6000,
      cacheReadTokens: 4500,
      cacheWriteTokens: 1500,
      outputTokens: 600,
    };

    expect(aiCostUsd(luna, usage)).toBe(0.0005325);
    expect(aiCostUsd(sol, usage)).toBe(0.0102);
    expect(aiCostUsd(sol62, usage)).toBe(0.0102);
    expect(aiCostUsd(model('gpt-6.1-terra'), usage)).toBe(0.0051);
    expect(aiCostUsd(model('gpt-6.2-astra'), usage)).toBe(0.0408);
    expect(
      aiCostUsd(luna, {
        inputTokens: 1000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
      }),
    ).toBe(0.0001);
  });

  it('charges the long-context price for all of a request past the threshold', () => {
    const usage = {
      inputTokens: 300_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 1000,
    };

    // 300 000 × 0.20 + 1 000 × 0.75 (not 1.00: the output is 1.5 times, stage 10, part 48).
    expect(aiCostUsd(luna, usage)).toBe(0.06075);
    expect(aiCostUsd(luna, { ...usage, inputTokens: 272_000 })).toBe(0.0277);
    // 300 000 × 4 + 1 000 × 15.
    expect(aiCostUsd(sol62, usage)).toBe(1.215);
    // The cache of a long request at its long prices: 50 000 plain × 4, 300 000 read × 0.20,
    // 50 000 written × 5, 2 000 out × 15.
    expect(
      aiCostUsd(sol62, {
        inputTokens: 400_000,
        cacheReadTokens: 300_000,
        cacheWriteTokens: 50_000,
        outputTokens: 2000,
      }),
    ).toBe(0.54);
  });

  it('keeps eight decimals of a dollar', () => {
    expect(
      aiCostUsd(luna, { inputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 0, outputTokens: 0 }),
    ).toBe(0.00000001);
  });

  it('describes every model in the form the «AI» section reads', () => {
    expect(
      AiModelListResponseSchema.parse({ models: AI_MODELS, defaultModel: DEFAULT_AI_MODEL }).models,
    ).toHaveLength(5);
  });
});
