import { describe, expect, it } from 'vitest';
import {
  AI_EFFORTS,
  AI_MODEL_IDS,
  AI_MODELS,
  aiCostUsd,
  aiModel,
  AiModelListResponseSchema,
  DEFAULT_AI_MODEL,
  effortFor,
} from './ai-models.js';

const luna = aiModel('gpt-6-luna')!;
const sol = aiModel('gpt-6.1-sol')!;

describe('the models of the AI', () => {
  it('has the default model first, and the model to compare it with', () => {
    expect(AI_MODEL_IDS).toEqual(['gpt-6-luna', 'gpt-6.1-sol']);
    expect(DEFAULT_AI_MODEL).toBe('gpt-6-luna');
    expect(aiModel('claude-haiku-4-5')).toBeUndefined();
  });

  it('pins the prices of OpenAI, per million tokens, doubled past 272 000 tokens of input', () => {
    // From developers.openai.com/api/docs/pricing (2026-10-12): changing one is a decision.
    expect(luna.prices).toEqual({ input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 });
    expect(sol.prices).toEqual({ input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 });
    for (const model of AI_MODELS) {
      expect(model.longContextTokens).toBe(272_000);
      expect(model.longContextPrices).toEqual({
        input: model.prices.input * 2,
        cachedInput: model.prices.cachedInput * 2,
        cacheWrite: model.prices.cacheWrite * 2,
        output: model.prices.output * 2,
      });
    }
  });

  it('knows which efforts of reasoning each model takes', () => {
    expect(luna.efforts).toEqual(AI_EFFORTS);
    expect(sol.efforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    for (const model of AI_MODELS) expect(model.efforts).toContain(model.defaultEffort);
  });

  it('asks a model for the effort set, or the nearest larger one it takes', () => {
    expect(effortFor(luna, 'none')).toBe('none');
    expect(effortFor(luna, 'low')).toBe('low');
    expect(effortFor(sol, 'none')).toBe('low');
    expect(effortFor(sol, 'high')).toBe('high');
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

    expect(aiCostUsd(luna, usage)).toBe(0.061);
    expect(aiCostUsd(luna, { ...usage, inputTokens: 272_000 })).toBe(0.0277);
  });

  it('keeps eight decimals of a dollar', () => {
    expect(
      aiCostUsd(luna, { inputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 0, outputTokens: 0 }),
    ).toBe(0.00000001);
  });

  it('describes every model in the form the «AI» section reads', () => {
    expect(
      AiModelListResponseSchema.parse({ models: AI_MODELS, defaultModel: DEFAULT_AI_MODEL }).models,
    ).toHaveLength(2);
  });
});
