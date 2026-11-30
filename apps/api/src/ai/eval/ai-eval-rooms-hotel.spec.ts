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
 * The dialogues of stage 10, part 40 (the task of 30.11): the text of a hotel still loading is no
 * «сведений нет» (ru-160), a large party found nowhere in one room is offered the rooms, not «отеля
 * нет» (ru-161).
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
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
];
const HOTEL = {
  hotel: 'Wyndham',
  country: null,
  resort: null,
  departure: null,
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 3,
  children_ages: [5, 7, 9],
};

describe('the hotel of a party and its text (stage 10, part 40)', () => {
  it('tells a text of a hotel still loading as such, never «сведений нет» (ru-160)', async () => {
    expect(scenario('ru-160-hotel-info-loading').hotelInfo).toBe('loading');
    const later = await run('ru-160-hotel-info-loading', [
      ...LISTED,
      modelCall('get_hotel_info', { offer: '№1', list: null }),
      modelText('Уточню, что рядом с отелем, и напишу вам.'),
    ]);
    const none = await run('ru-160-hotel-info-loading', [
      ...LISTED,
      modelCall('get_hotel_info', { offer: '№1', list: null }),
      modelText('Сведений об этом отеле нет.'),
    ]);

    expect(later.violations).toEqual([]);
    expect(sent(later.requests)).toContain('loading');
    expect(none.violations).toContain('said_forbidden');
  });

  it('offers the rooms to a party found nowhere in one room, never «отеля нет» (ru-161)', async () => {
    expect(scenario('ru-161-hotel-one-room')).toMatchObject({ hotelSupply: 'none' });
    const rooms = await run('ru-161-hotel-one-room', [
      modelCall('find_hotel_tours', HOTEL),
      modelText(
        'На шестерых в одном номере этого отеля вариантов нет.\nМожно разместиться в двух номерах: кто с кем будет жить?',
      ),
    ]);
    const gone = await run('ru-161-hotel-one-room', [
      modelCall('find_hotel_tours', HOTEL),
      modelText('Этого отеля нет в продаже на ваши даты.'),
    ]);

    expect(rooms.violations).toEqual([]);
    expect(sent(rooms.requests)).toContain('party_in_one_room');
    expect(gone.violations).toEqual(expect.arrayContaining(['fact_missing', 'said_forbidden']));
  });
});
