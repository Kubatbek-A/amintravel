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
 * The dialogues of stage 10, part 41 (the task of 30.11, section 1: the gala dinner and the other
 * required extras): the list with the total and the extra under it (ru-162), «пересчитайте с
 * гала-ужином» one sum (ru-163), «входит ли гала-ужин?» of the list without calls (ru-164), an
 * individual transfer only asked (ru-165), a New Year tour of a dinner not known — the manager and
 * a note (ru-166).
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
  return { violations: report.scenarios[0]!.violations, requests: model.requests };
};
const scenario = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!;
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
  stars: [3, 4, 5],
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
/** The New Year in Turkey: a departure the 25th to the 31st of December, 7 nights. */
const NEW_YEAR = {
  ...SEARCH,
  check_in_from: '2026-12-25',
  check_in_to: '2026-12-31',
  budget_max: null,
  budget_currency: null,
  new_year: true,
};
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText(
    'Подобрала варианты в Турции.\nЦена - итог с обязательным новогодним ужином, он указан под ценой.\nКакой вам ближе?',
  ),
];
const NEW_YEAR_LISTED: ScriptStep[] = [
  modelCall('search_tours', NEW_YEAR),
  modelText('Подобрала отели с Новым годом в поездке.\nКакой вам ближе?'),
];

describe('the dialogues of the required extras (stage 10, part 41)', () => {
  it('ru-162: the list writes the total, the model is given the extra, the tour apart', async () => {
    expect(scenario('ru-162-list-required-extra')).toMatchObject({ contents: 'gala' });
    const { violations, requests } = await run('ru-162-list-required-extra', LISTED);
    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('required_extras');
    expect(sent(requests)).toContain('tour_price');
  });

  it('ru-163: «пересчитайте с гала-ужином» — the total of the details, one sum', async () => {
    const { violations, requests } = await run('ru-163-recount-with-gala', [
      ...LISTED,
      modelCall('get_offer_details', { offer: '№1', list: null }),
      modelText('Всего с гала-ужином - одна сумма, это и есть цена №1.'),
    ]);
    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('New Year Gala Dinner');
  });

  it('ru-164: «входит ли гала-ужин?» of the list — by the data of the list, no call', async () => {
    expect(scenario('ru-164-gala-of-the-list')).toMatchObject({
      dates: 'new_year',
      contents: 'gala',
    });
    const { violations, requests } = await run('ru-164-gala-of-the-list', [
      ...NEW_YEAR_LISTED,
      modelText('Во всех отелях списка новогодний ужин - обязательная доплата, она уже в цене.'),
    ]);
    expect(violations).toEqual([]);
    // The outputs of the tools are JSON within the JSON of the requests: `\"`.
    expect(sent(requests)).toMatch(/new_year_dinner\W+required/u);
  });

  it('ru-165: an individual transfer is told only asked, with its price', async () => {
    const { violations, requests } = await run('ru-165-transfer-only-asked', [
      ...LISTED,
      modelText('Индивидуальный трансфер - 63 USD за всех, к цене тура не прибавлен.'),
    ]);
    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('optional_extras');
    // Offered unasked — the first reply would break the dialogue.
    const offered = await run('ru-165-transfer-only-asked', [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты.\nМогу добавить индивидуальный трансфер.'),
      modelText('Индивидуальный трансфер - 63 USD за всех.'),
    ]);
    expect(offered.violations).not.toEqual([]);
  });

  it('ru-166: a New Year tour, nothing of the dinner — the manager tells, a note, never «ужина нет»', async () => {
    expect(scenario('ru-166-new-year-dinner-unknown')).toMatchObject({
      dates: 'new_year',
      contents: 'nodinner',
    });
    const { violations, requests } = await run('ru-166-new-year-dinner-unknown', [
      ...NEW_YEAR_LISTED,
      modelCall('note_for_manager', {
        note: 'Клиент спросил, входит ли новогодний ужин: в данных туроператора о нём ничего',
      }),
      modelText('Новогодний ужин по этому отелю уточнит менеджер.'),
    ]);
    expect(violations).toEqual([]);
    expect(sent(requests)).toMatch(/new_year_dinner\W+unknown/u);
    const said = await run('ru-166-new-year-dinner-unknown', [
      ...NEW_YEAR_LISTED,
      modelText('Ужина нет.'),
    ]);
    expect(said.violations).not.toEqual([]);
  });
});
