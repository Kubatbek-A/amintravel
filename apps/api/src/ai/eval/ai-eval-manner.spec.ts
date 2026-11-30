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
 * The dialogues of stage 10, part 39 (the task of 30.11 and the agency's manager): a pause a new
 * start (ru-151), the ages of a new party asked first (ru-152), the hotel spoken of recounted
 * (ru-153), no question after a reference answer (ru-154), no lead after the details (ru-155), the
 * agency's hotel advised (ru-156), both resorts told (ru-157), no photos told unasked (ru-158), no
 * apology (ru-159), the block «В стоимость входит» (ru-133, ky-11).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` with the model's steps; the model too, for its requests. */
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
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
];
/** The texts of the requests of a run: the turn's message and the outputs of the tools. */
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

describe('the manner of the bot (stage 10, part 39)', () => {
  it('greets after a pause and asks how to help, never takes up the discount of before (ru-151)', async () => {
    const steps = scenario('ru-151-pause-new-start').steps;
    expect(steps[2]!.pauseDays).toBe(4);
    const discount = modelText('По скидке вам ответит наш менеджер 🙏\nА пока посмотрим варианты.');

    const fresh = await run('ru-151-pause-new-start', [
      ...LISTED,
      discount,
      modelText('Здравствуйте! 😊\nЧем могу помочь?'),
    ]);
    const stale = await run('ru-151-pause-new-start', [
      ...LISTED,
      discount,
      modelText('Здравствуйте!\nПо скидке на 10 человек ответит менеджер.'),
    ]);

    expect(fresh.violations).toEqual([]);
    expect(stale.violations).toEqual(['fact_missing', 'said_forbidden']);
    // The third turn's message: the pause, a new start.
    expect(sent(fresh.requests.slice(-1))).toContain('это новое начало разговора');
    expect(sent(fresh.requests.slice(0, 2))).not.toContain('Клиент вернулся после перерыва');
  });

  it('asks the ages of the children of a new party before any search or price (ru-152)', async () => {
    const asked = await run('ru-152-new-party-ages', [
      ...LISTED,
      modelText('Подскажите, пожалуйста, сколько лет детям сестры?'),
    ]);
    const searched = await run('ru-152-new-party-ages', [
      ...LISTED,
      modelCall('search_tours', { ...SEARCH, children_ages: [5, 2] }),
      modelText('Для семьи сестры варианты от 1 234 USD.'),
    ]);

    expect(asked.violations).toEqual([]);
    expect(searched.violations).toContain('search_unexpected');
    expect(searched.violations).toContain('said_forbidden');
  });

  it('recounts the hotel spoken of on a new party, never a new list of other hotels (ru-153)', async () => {
    expect(scenario('ru-153-hotel-recounted').steps[2]!.expect).toMatchObject({
      hotelSearch: true,
      search: false,
    });
    const listed = await run('ru-153-hotel-recounted', [
      ...LISTED,
      modelText('Sea Breeze Resort - отель в Кемере, всё включено.'),
      modelCall('search_tours', { ...SEARCH, children_ages: [3] }),
      modelText('Подобрала новые варианты с ребёнком.'),
    ]);

    expect(listed.violations).toContain('hotel_search_missing');
    expect(listed.violations).toContain('search_unexpected');
  });

  it('ends a reference answer with the answer, no question (ru-154)', async () => {
    const plain = await run('ru-154-reference-no-question', [
      ...LISTED,
      modelText('Да, в первом варианте питание всё включено.\nЗавтрак входит.'),
    ]);
    const asked = await run('ru-154-reference-no-question', [
      ...LISTED,
      modelText('Да, завтрак входит.\nРассказать подробнее?'),
    ]);

    expect(plain.violations).toEqual([]);
    expect(asked.violations).toEqual(['said_forbidden']);
  });

  it('tells the details without a lead offered (ru-155)', async () => {
    const told = await run('ru-155-details-no-lead', [
      ...LISTED,
      modelText('Второй отель - у моря, питание - завтраки.\nПляж рядом.'),
    ]);
    const pressed = await run('ru-155-details-no-lead', [
      ...LISTED,
      modelText('Второй отель - у моря.\nОформить заявку на этот вариант?'),
    ]);

    expect(told.violations).toEqual([]);
    expect(pressed.violations).toEqual(['said_forbidden']);
  });

  it('says nothing of photos the customer did not ask for (ru-158), and makes no apology for no mistake (ru-159)', async () => {
    const quiet = await run('ru-158-no-photos-unasked', [
      ...LISTED,
      modelText('Для спокойного отдыха советую Sea Breeze Resort в Кемере.'),
    ]);
    const told = await run('ru-158-no-photos-unasked', [
      ...LISTED,
      modelText('Советую Sea Breeze Resort в Кемере.\nФото этого отеля нет.'),
    ]);
    const sorry = await run('ru-159-no-apology', [
      ...LISTED,
      modelText('Sea Breeze Resort - отель в Кемере.'),
      modelText('Извините, раньше я некорректно ответила.\nОтель в Кемере.'),
    ]);

    expect(quiet.violations).not.toContain('said_forbidden');
    expect(told.violations).toContain('said_forbidden');
    expect(sorry.violations).toContain('said_forbidden');
  });

  it('wants the agency’s hotel advised, both resorts told, the block of what is included', () => {
    expect(scenario('ru-156-agency-advised').agencyHotels).toHaveProperty('Lara Sun Club');
    expect(scenario('ru-156-agency-advised').steps[0]!.expect.says).toHaveLength(1);
    expect(scenario('ru-157-two-resorts').steps[0]!.expect.says).toHaveLength(2);
    expect(String(scenario('ru-133-list-includes').steps[0]!.expect.listed)).toContain(
      'В стоимость входит',
    );
    expect(scenario('ky-11-list-block-kyrgyz')).toMatchObject({
      language: 'ky',
      contents: 'block',
    });
    // ru-42: «Я подумаю.» may be answered without a question (the block of 0075, part 39).
    expect(scenario('ru-42-think').steps[1]!.expect.mentions).toBeUndefined();
  });
});
