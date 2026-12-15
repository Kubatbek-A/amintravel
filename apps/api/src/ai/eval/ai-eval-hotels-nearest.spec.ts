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
 * The dialogue of stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на них
 * нет, то отправляем сразу даты на которые есть вылеты»): Turkey from Bishkek, the flight of the
 * dates full — the list of the nearest date with seats at once, its date said, no leave asked.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const run = async (id: string, steps: ScriptStep[]) => {
  const model = new ScriptedModelClient(steps);
  const report = await runAiEval({
    model,
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
  const replies = report.scenarios[0]!.replies ?? [];
  return {
    failure: report.scenarios[0]!.failure,
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    byStep: replies.map((reply) => reply.violations),
  };
};

const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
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
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the hotels of the nearest date at once (stage 10, part 102)', () => {
  it('ru-242: the flight of the dates full — the list of the nearest date with seats, its date said', async () => {
    const told = await run('ru-242-hotels-nearest-list', [
      modelCall('search_tours', TURKEY),
      modelText(
        'На 01.11-07.11 из Бишкека мест на рейсе уже нет - показываю ближайшие варианты на 14.11.\nКакой вам ближе?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.lists[0]).not.toBeNull();
    // The answer of the tool, as the model read it (a string of JSON in the request).
    const read = (text: string) => JSON.stringify(text).slice(1, -1);
    expect(told.sent).toContain(read('"nearest_shown":{"asked":"01.11–07.11","shown":"14.11"}'));
    // The offers of another date than asked are said to be so (stage 10, part 93).
    expect(told.sent).toContain(read('"differs":["вылет 14.11, а просили 01.11–07.11"]'));
  });

  it('ru-242: a reply that asks leave to look at other dates — caught', async () => {
    const told = await run('ru-242-hotels-nearest-list', [
      modelCall('search_tours', TURKEY),
      modelText('На эти даты мест уже нет.\nПосмотреть другие даты?'),
    ]);

    expect(told.byStep[0]).toContain('nearest_not_sent');
  });
});
