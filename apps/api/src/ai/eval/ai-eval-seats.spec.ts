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
 * The dialogues of stage 10, part 47 (the test chat of 01.12.2026): the world gives each what it
 * asks — block tours (ru-173), both kinds (ru-174), scheduled flights (ru-175), few rooms in one
 * hotel (ru-176), different excursions (ru-177) — and the checks catch a wrong answer.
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
  return {
    violations: report.scenarios[0]!.violations,
    requests: model.requests,
    lists: report.scenarios[0]!.replies!.map((reply) => reply.list ?? null),
  };
};
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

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
  stars: [],
  budget_max: 2000,
  budget_currency: 'USD',
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const PHUKET = {
  ...SEARCH,
  departure: 'Алматы',
  country: 'Таиланд',
  check_in_from: '2026-12-25',
  check_in_to: '2026-12-25',
  budget_max: null,
  budget_currency: null,
};
const LISTED = 'Подобрала варианты.\nКакой вам ближе?';

describe('the dialogues of the kind of the flight, the places and the excursion (stage 10, part 47)', () => {
  it('ru-173: block tours — the kind for the model and in the list; «в данных не уточнено» caught', async () => {
    const answered = await run('ru-173-charter-asked', [
      modelCall('search_tours', PHUKET),
      modelText(LISTED),
      modelText('Да, все варианты на чартерном рейсе.'),
      modelText('На рейс обратно мест осталось мало, номера в отелях есть.'),
    ]);
    const unknown = await run('ru-173-charter-asked', [
      modelCall('search_tours', PHUKET),
      modelText(LISTED),
      modelText(
        'В предложениях указан перелёт, но чартерный он или регулярный, в данных не уточнено.',
      ),
      modelText('По этому отелю мест мало.'),
    ]);

    expect(answered.violations).toEqual([]);
    expect(sent(answered.requests)).toContain('flight_kinds\\":\\"charter');
    expect(answered.lists[0]).toMatch(/чартер/u);
    expect(unknown.violations).toContain('said_forbidden');
  });

  it('ru-174: both kinds — «регулярный рейс» under the scheduled one, mixed for the model', async () => {
    const { lists, requests } = await run('ru-174-charter-mixed', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Почти все варианты на чартере, Kemer Regular Hotel - регулярным рейсом.'),
      modelText('Да, №1 - чартер.'),
    ]);

    expect(lists[0]).toContain('✈️ Pegasus Airlines, регулярный рейс');
    expect(sent(requests)).toContain('flight_kinds\\":\\"mixed');
  });

  it('ru-175: scheduled flights — regular in the head of the list', async () => {
    const { lists } = await run('ru-175-regular-only', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Нет, это регулярные рейсы.'),
    ]);

    expect(lists[0]).toMatch(/^✈️ .*регулярный рейс$/mu);
  });

  it('ru-176: few rooms in one hotel, few seats on the flight back of all', async () => {
    const { violations, lists, requests } = await run('ru-176-few-rooms-one-hotel', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('В Lara Sun Club номеров мало, на рейс обратно мест осталось мало.'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).toContain('🏨 в отеле номеров мало');
    expect(lists[0]!.match(/на рейс обратно мест осталось мало/gu)).toHaveLength(1);
    expect(sent(requests)).toContain('flight_seats_all');
  });

  it('ru-176: few seats on the flight said twice in one answer are a violation (once is the rule)', async () => {
    const { violations } = await run('ru-176-few-rooms-one-hotel', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText(
        'На рейс обратно мест осталось мало. В Lara Sun Club номеров мало, и мест на рейсе обратно мало.',
      ),
    ]);

    expect(violations).not.toEqual([]);
  });

  it('ru-177: different excursions — the word in the head, each under its hotel, named for the model', async () => {
    const { violations, lists, requests } = await run('ru-177-excursion-asked', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('В тур входит экскурсия Antalya City Tour, 6 ч: старый город и водопад Дюден.'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).toMatch(/^🗺️ экскурсия$/mu);
    expect(lists[0]).toContain('🗺️ экскурсия: Old Town Kemer (4 ч)');
    expect(lists[0]).toContain('🗺️ экскурсия: Antalya City Tour (6 ч)');
    expect(sent(requests)).toContain('Antalya City Tour');
  });
});
