import { EVAL_RUN_TEXT_MAX, EVAL_VIOLATION_CODES } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import type { EvalScenarioReport } from './ai-eval.js';
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { scenarioInfos, scenarioResult, shortText, withDraft } from './eval-run-result.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

const report = (overrides: Partial<EvalScenarioReport> = {}): EvalScenarioReport => ({
  id: 't-1',
  language: 'ru',
  turns: 2,
  requests: 3,
  inputTokens: 100,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 10,
  reasoningTokens: 0,
  costUsd: 0.001,
  turnMs: [5, 6],
  failure: null,
  violations: [],
  skipped: false,
  ...overrides,
});
const SCENARIO: EvalScenario = {
  id: 't-1',
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [
    { text: 'Нужен тур в Турцию', expect: {} },
    { text: null, type: 'audio', voice: 'Беру первый', expect: {} },
  ],
};

/** What a run of the check keeps of a dialogue (stage 10, part 10). */
describe('the outcome of a dialogue of a run', () => {
  it('names the same codes as the checks of the turns', () => {
    expect([...EVAL_VIOLATION_CODES]).toEqual([...EVAL_VIOLATIONS]);
  });

  it('keeps a clean dialogue as numbers only', () => {
    expect(scenarioResult(report(), SCENARIO)).toEqual({
      id: 't-1',
      clean: true,
      violations: [],
      failure: null,
      skipped: false,
      costUsd: 0.001,
      turns: 2,
      steps: [],
    });
    expect(scenarioResult(report({ skipped: true }), SCENARIO).clean).toBe(false);
    expect(scenarioResult(report({ failure: 'refusal' }), SCENARIO).clean).toBe(false);
  });

  it('keeps of a step with a violation the customer’s message and the reply, cut, and nothing of the calls', () => {
    const kept = scenarioResult(
      report({
        violations: ['search_missing', 'style_lines'],
        replies: [
          {
            step: 2,
            violations: ['search_missing', 'style_lines'],
            tools: ['search_tours'],
            calls: [{ name: 'search_tours', arguments: '{"country":"Турция"}' }],
            reply: 'а'.repeat(EVAL_RUN_TEXT_MAX + 50),
            list: '№1 — отель',
          },
        ],
      }),
      SCENARIO,
    );
    expect(kept.clean).toBe(false);
    expect(kept.steps).toEqual([
      {
        step: 2,
        violations: ['search_missing', 'style_lines'],
        customer: 'Беру первый',
        reply: `${'а'.repeat(EVAL_RUN_TEXT_MAX - 1)}…`,
      },
    ]);
    expect(JSON.stringify(kept)).not.toContain('Турция');
    expect(JSON.stringify(kept)).not.toContain('отель');
    expect(shortText('коротко')).toBe('коротко');
  });

  it('puts the draft of a prompt in place of its active text, the rest as it is', () => {
    const active: ActivePrompts = new Map([
      ['system.role', { version: 2, content: 'Роль' }],
      ['system.sales', { version: 4, content: 'Продажи' }],
    ]);
    expect(withDraft(active, null)).toBe(active);
    const draft = withDraft(active, { key: 'system.sales', content: 'Черновик' });
    expect([...draft]).toEqual([
      ['system.role', { version: 2, content: 'Роль' }],
      ['system.sales', { version: 0, content: 'Черновик' }],
    ]);
    expect(active.get('system.sales')?.content).toBe('Продажи');
  });

  it('lists every dialogue of the set by its id, channel and first message', () => {
    const infos = scenarioInfos(EVAL_SCENARIOS);
    expect(infos).toHaveLength(EVAL_SCENARIOS.length);
    expect(new Set(infos.map((info) => info.id)).size).toBe(infos.length);
    expect(scenarioInfos([SCENARIO])).toEqual([
      { id: 't-1', language: 'ru', channel: 'whatsapp', steps: 2, first: 'Нужен тур в Турцию' },
    ]);
  });
});
