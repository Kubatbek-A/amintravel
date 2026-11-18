import { describe, expect, it } from 'vitest';
import {
  EVAL_RUN_DEFAULT_BUDGET_USD,
  EVAL_RUN_MAX_BUDGET_USD,
  EvalRunErrorCode,
  EvalRunStartSchema,
  EvalRunSummarySchema,
} from './ai-eval-runs.js';

/** The start of a run of the check from the panel (stage 10, part 10). */
describe('the start of a run of the check', () => {
  it('runs the whole set with a ceiling of two dollars unless told otherwise', () => {
    expect(EvalRunStartSchema.parse({})).toEqual({
      scenarios: [],
      budgetUsd: EVAL_RUN_DEFAULT_BUDGET_USD,
    });
    expect(EVAL_RUN_DEFAULT_BUDGET_USD).toBe(2);
    expect(EVAL_RUN_MAX_BUDGET_USD).toBe(10);
  });

  it('takes chosen dialogues, a ceiling up to ten dollars and the draft of a prompt', () => {
    expect(
      EvalRunStartSchema.parse({
        scenarios: ['ru-01', 'ig-01'],
        budgetUsd: 10,
        prompt: { key: 'system.sales', content: 'Черновик' },
      }),
    ).toEqual({
      scenarios: ['ru-01', 'ig-01'],
      budgetUsd: 10,
      prompt: { key: 'system.sales', content: 'Черновик' },
    });
  });

  it('refuses a ceiling out of bounds, a dialogue named twice, an empty draft, an unknown key and more', () => {
    for (const body of [
      { budgetUsd: 0 },
      { budgetUsd: 10.01 },
      { budgetUsd: '2' },
      { scenarios: ['ru-01', 'ru-01'] },
      { scenarios: [''] },
      { prompt: { key: 'system.sales', content: '  ' } },
      { prompt: { key: 'system.nope', content: 'x' } },
      { prompt: { key: 'system.sales', content: 'x', version: 1 } },
      { extra: 1 },
    ]) {
      expect(EvalRunStartSchema.safeParse(body).success).toBe(false);
    }
    expect(EvalRunErrorCode).toEqual({
      busy: 'EVAL_RUN_BUSY',
      unknownScenario: 'EVAL_RUN_UNKNOWN_SCENARIO',
    });
  });

  it('lists a run without its dialogues', () => {
    expect(Object.keys(EvalRunSummarySchema.shape)).not.toContain('results');
  });
});
