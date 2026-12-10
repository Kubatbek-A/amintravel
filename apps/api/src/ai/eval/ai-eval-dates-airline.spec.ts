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
 * The dialogues of stage 10, part 24 (the agency's tasks 3 and 8 of 23.11): the other dates of a
 * search of several rooms under the customer's direction (ru-124), the airline of each variant
 * (ru-125).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` of EVAL_SCENARIOS with the model's steps; the texts of every turn. */
const run = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });

/** A search of the next month (November of NOW). */
const MONTH = {
  departure: null,
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-30',
  nights_from: 7,
  nights_to: 7,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  new_year: false,
  direction: null,
  cheaper: false,
  return_date: null,
  must_include: null,
  occasion: null,
};
const TWO = { adults: 2, children_ages: [] };

describe('the other dates of a search of several rooms under the customer’s direction (ru-124)', () => {
  const search = modelCall('search_tours', {
    ...MONTH,
    country: 'Китай',
    destination: 'Хайнань',
    adults: 6,
    rooms: [TWO, TWO, TWO],
  });

  it('passes the reply that names no other date; the list is headed «Хайнань из Бишкека» (the owner, 2026-12-02)', async () => {
    const report = await run('ru-124-rooms-other-dates', [
      search,
      modelText('Подобрала отели, цена за номер на 2 взрослых.\nКакой вам ближе?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![0]!.list).toMatch(/^Хайнань из Бишкека$/mu);
  });

  it('catches an offer of the other dates, and 2-3 cheapest of them, in the answer with the list (the owner, 2026-12-02)', async () => {
    for (const [said, dated] of [
      [
        'Подобрала отели, цена за номер на 2 взрослых.\nЕсть и другие даты вылета в ноябре - подскажу цены.\nКакой вам ближе?',
        false,
      ],
      [
        'Подобрала отели на 1 ноября, цена за номер на 2 взрослых.\nДешевле всего ещё 8 ноября от 1 266 USD и 15 ноября от 1 483 USD.\nЕсть и другие даты ноября - подскажу цены.\nКакой вам ближе?',
        true,
      ],
    ] as const) {
      // Stage 10, part 93: the dates of no tool are asked to be written again once (reply_check);
      // the model writes the same.
      const report = await run('ru-124-rooms-other-dates', [
        search,
        modelText(said),
        modelText(said),
      ]);

      // The dates of no tool, written again the same: date_unknown too (stage 10, part 93).
      expect(report.scenarios[0]!.violations).toEqual(
        dated ? ['date_unknown', 'said_forbidden'] : ['said_forbidden'],
      );
    }
  });

  it('catches every other date of the window in one line (stage 10, part 27)', async () => {
    const said = modelText(
      'Подобрала отели на 1 ноября, цена за номер на 2 взрослых.\nДругие даты вылета: 4 ноября от 1 266 USD, 8 ноября от 1 483 USD, 11 ноября от 1 738 USD, 15 ноября от 1 266 USD.\nКакой вам ближе?',
    );
    // Stage 10, part 93: asked once to write the dates again (reply_check), the same written.
    const report = await run('ru-124-rooms-other-dates', [search, said, said]);

    expect(report.scenarios[0]!.violations).toEqual(['date_unknown', 'said_forbidden']);
  });

  it('catches «только на эту дату»', async () => {
    const report = await run('ru-124-rooms-other-dates', [
      search,
      modelText(
        'Подобрала отели, цена за номер на 2 взрослых.\nВ ноябре нашлись варианты только на эту дату.\nКакой вам ближе?',
      ),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('reads «только 27-е», «только на 27 января», «других дат нет» as one date, not «только 3 номера»', () => {
    const avoids = EVAL_SCENARIOS.find((one) => one.id === 'ru-124-rooms-other-dates')!.steps[0]!
      .expect.avoids!;
    for (const said of [
      'В январе есть только 27-е.',
      'Нашлись туры только на 27 января.',
      'Вылеты только 27.01.',
      'Других дат нет.',
      'Есть и другие даты: 20.01 от 1 300 USD.',
    ]) {
      expect(avoids.some((pattern) => pattern.test(said))).toBe(true);
    }
    for (const said of [
      'Нужно только 3 номера.',
      'Дешевле всего 20.01 от 1 300 USD, 22.01 от 1 310 USD и 25 января от 1 320 USD.',
    ]) {
      expect(avoids.some((pattern) => pattern.test(said))).toBe(false);
    }
  });
});

describe('the airline of each variant of a list (ru-125)', () => {
  const search = modelCall('search_tours', {
    ...MONTH,
    country: 'ОАЭ',
    resorts: ['Абу-Даби'],
    destination: 'Абу-Даби',
    adults: 2,
    rooms: null,
  });
  const listed = modelText('Подобрала два отеля в Абу-Даби.\nКакой вам ближе?');

  it('lists «✈️ Air Arabia» and «✈️ Etihad Airways» under the variants, and passes the answer of both', async () => {
    const report = await run('ru-125-airline-of-each', [
      search,
      listed,
      modelText('По №1 перелёт Air Arabia, по №2 - Etihad Airways.\nКакой вариант смотрим?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    const list = report.scenarios[0]!.replies![0]!.list;
    expect(list).toMatch(/^✈️ Air Arabia$/mu);
    expect(list).toMatch(/^✈️ Etihad Airways$/mu);
  });

  it('catches the answer of one variant', async () => {
    const report = await run('ru-125-airline-of-each', [
      search,
      listed,
      modelText('По №1 - Air Arabia.\nКакой вариант смотрим?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['fact_missing']);
  });
});
