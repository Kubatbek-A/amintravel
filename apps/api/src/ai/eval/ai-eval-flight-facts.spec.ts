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
 * The dialogues of stage 10, part 51 (the owner of 01.12.2026: «нужно всегда корректно отвечать по
 * доп вопросам как еда в самолете, вес, время»): the facts of a flight told at once, the meal on
 * board asked of the knowledge base (ru-179); the flights of a scheduled flight read off the draft
 * named, the manager confirms them (ru-180).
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
  one_room: null,
};
const LISTED = 'Подобрала варианты в Турции.\nКакой вам ближе?';
const DETAILS = { offer: '№1', list: null };

describe('the dialogues of the facts of a flight (stage 10, part 51)', () => {
  it('ru-179: how long, which aircraft, how much baggage, the meal on board — the facts at once, the meal by the knowledge base', async () => {
    const told = await run('ru-179-flight-facts-asked', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelCall('get_offer_details', DETAILS),
      modelCall('search_knowledge_base', { query: 'питание на борту самолёта' }),
      modelText(
        'Лететь около 6 ч 15 мин, самолёт Airbus A320.\nБагаж 20 кг и ручная кладь 8 кг.\nО питании на борту уточнит менеджер.',
      ),
    ]);
    const vague = await run('ru-179-flight-facts-asked', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Расписание, багаж и питание пока не подтверждены, уточнит менеджер.'),
    ]);

    expect(told.violations).toEqual([]);
    // What the model read: the aircraft and the length of the flight there.
    expect(sent(told.requests)).toContain('Airbus A320');
    expect(sent(told.requests)).toContain('6 ч 15 мин');
    expect(vague.violations).toEqual(
      expect.arrayContaining(['fact_missing', 'said_forbidden', 'knowledge_missing']),
    );
  });

  it('ru-180: the flight of a scheduled tour read off the draft — named, with the manager to confirm it', async () => {
    const told = await run('ru-180-scheduled-flight-from-booking', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelCall('get_offer_details', DETAILS),
      modelText(
        'Вылет 02.11 в 07:40 рейсом PC 761, обратно 09.11 в 13:20 рейсом PC 760.\nЭто регулярный рейс по расписанию, окончательно его подтвердит менеджер.',
      ),
    ]);
    const vague = await run('ru-180-scheduled-flight-from-booking', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Время вылета пока не подтверждено, его уточнит менеджер.'),
    ]);

    expect(told.violations).toEqual([]);
    expect(sent(told.requests)).toContain('flight_note');
    expect(sent(told.requests)).toContain('PC 761');
    expect(vague.violations).toEqual(expect.arrayContaining(['fact_missing', 'said_forbidden']));
  });
});
