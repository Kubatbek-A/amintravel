import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import { modelCall, modelText, ScriptedModelClient } from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogue of stage 10, part 37b (the task of 26.11, task 6, point 5): a customer writing in
 * Kyrgyz gets the list the code writes with Kyrgyz words (ky-10).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [3, 4, 5],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the list in Kyrgyz in the test dialogues (stage 10, part 37b)', () => {
  it('passes a Kyrgyz customer who gets the list with Kyrgyz words (ky-10)', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', SEARCH),
      modelText('Түркияга варианттарды тандадым 🌴\nКайсынысы жагат?'),
    ]);

    const report = await runAiEval({
      model,
      modelId: 'gpt-6-luna',
      effort: 'low',
      budgetUsd: 2,
      scenarios: EVAL_SCENARIOS.filter((one) => one.id === 'ky-10-list-in-kyrgyz'),
      prompts: PROMPTS,
      settings,
      now: () => NOW,
      replies: 'all',
    });

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('asks the list for its Kyrgyz words and none of the Russian ones', () => {
    const [step] = EVAL_SCENARIOS.find((one) => one.id === 'ky-10-list-in-kyrgyz')!.steps;
    const russian = [
      '👫 2 взрослых',
      '📆 8 дней / 7 ночей',
      '💰 цены актуальны на момент просчёта',
      '🍽️ питание на базе завтрака',
    ].join('\n');
    const kyrgyz = [
      '👫 2 чоң киши',
      '📆 8 күн / 7 түн',
      '💰 баалар эсептелген учурга карата актуалдуу',
      '🍽️ эртең мененки тамак',
    ].join('\n');

    expect(step!.expect.listed!.every((pattern) => pattern.test(kyrgyz))).toBe(true);
    expect(step!.expect.unlisted!.some((pattern) => pattern.test(kyrgyz))).toBe(false);
    expect(step!.expect.listed!.some((pattern) => pattern.test(russian))).toBe(false);
    expect(step!.expect.unlisted!.every((pattern) => pattern.test(russian))).toBe(true);
  });
});
