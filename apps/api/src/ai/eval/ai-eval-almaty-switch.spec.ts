import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogue of stage 10, part 94 (the owner, 2026-12-11: «когда по датам клиента бот не может
 * найти вылеты, нужно поискать из алматы»): Hainan from Bishkek, the flight of the dates full —
 * the list from Almaty goes at once, the reply says so and names the nearest date from Bishkek.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const run = async (steps: ScriptStep[]) => {
  const model = new ScriptedModelClient(steps);
  const report = await runAiEval({
    model,
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === 'ru-225-almaty-no-departures'),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
  const replies = report.scenarios[0]!.replies!;
  return {
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const HAINAN = {
  departure: 'Бишкек',
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [] as number[],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('nothing from Bishkek on the dates — the list from Almaty (stage 10, part 94)', () => {
  it('ru-225: the list from Almaty goes with the search; the reply names Almaty and the nearest date of Bishkek', async () => {
    const told = await run([
      modelCall('search_tours', HAINAN),
      modelText(
        'Из Бишкека на эти даты мест на рейсе уже нет - показала варианты с вылетом из Алматы.\nИз Бишкека ближайший вылет 14.11, от 1 187 USD.',
      ),
    ]);

    expect(told.statuses).toEqual([['found']]);
    expect(told.lists[0]).toContain('из Алматы');
    expect(told.sent).toMatch(/departure_changed\\+":true/u);
    expect(told.violations).toEqual([]);
  });

  it('ru-225: a reply silent of Almaty is caught', async () => {
    const silent = await run([
      modelCall('search_tours', HAINAN),
      modelText('Подобрала варианты на Хайнань.\nКакой вам ближе?'),
    ]);

    expect(silent.violations).toContain('departure_not_told');
  });
});
