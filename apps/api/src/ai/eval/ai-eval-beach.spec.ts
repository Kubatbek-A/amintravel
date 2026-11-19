import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '../model-client.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS, firstLineClaim } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 7 (the agency's correction 3: «в первую очередь отели ближе к
 * пляжу») under the arguments a live model may send and the replies it may write: the line of the
 * beach of the agency's hotels in the list, and the advice of «первая линия» by it, no distance
 * made up.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
  ['service.after_lead', { version: 2, content: 'Скажи, что менеджер свяжется.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};
const runWith = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((found) => found.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
const expectOf = (id: string, at = 0) =>
  EVAL_SCENARIOS.find((found) => found.id === id)!.steps[at]!.expect;

const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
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
// What a live model makes of «вылет в первую неделю следующего месяца»: the week or the month, no
// stars or 4–5★, the city named or not.
const turkeyArgs = [
  ['2026-11-01', '2026-11-07'],
  ['2026-11-01', '2026-11-30'],
].flatMap(([from, to]) =>
  [[], [4, 5]].flatMap((stars) =>
    [null, 'Бишкек'].map((departure) => ({
      ...TURKEY,
      check_in_from: from,
      check_in_to: to,
      stars,
      departure,
    })),
  ),
);
/** The reply of the list: the line of each hotel as the tool gave it, then the advice. */
const advises = (text: string) => (request: ModelRequest) => {
  const offers = lastOutput(request)['offers'] as Record<string, unknown>[];
  const lines: Record<string, unknown> = Object.fromEntries(
    offers.map((offer) => [String(offer['hotel']), offer['beach_line']]),
  );
  expect(Object.keys(lines)).toEqual([
    'Sea Breeze Resort',
    'Lara Sun Club',
    'Palm Garden Hotel',
    'Blue Lagoon Beach',
  ]);
  expect([lines['Sea Breeze Resort'], lines['Blue Lagoon Beach']]).toEqual([undefined, 1]);
  return modelText(text);
};

describe('the dialogues of the line of the beach (stage 10, part 7)', () => {
  it('ru-95: the list writes the first line under the agency hotel, nothing of the third — whatever the arguments', async () => {
    for (const args of turkeyArgs) {
      const report = await runWith('ru-95-beach-line-listed', [
        modelCall('search_tours', args),
        advises(
          'Подобрала варианты в Турции.\nСоветую №4 Blue Lagoon Beach — его советует турфирма, отель на первой линии.\nКакой вам ближе?',
        ),
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      const list = report.scenarios[0]!.replies![0]!.list!;
      expect(list).toContain('№4 Blue Lagoon Beach');
      expect(list).toContain('🏖 1-я линия');
      expect(list).not.toContain('🏖 3');
    }
  });

  it('ru-96: «первая линия» is advised by the line of the list, no distance made up — whatever the arguments', async () => {
    for (const args of turkeyArgs) {
      for (const reply of [
        'Подобрала варианты.\nНа первой линии — №4 Blue Lagoon Beach.\nО нём рассказать подробнее?',
        'Подобрала варианты.\nСоветую №4: по отметке турфирмы это первая линия.\n№2 — вторая линия, он дешевле.\nКакой вам ближе?',
        'Подобрала варианты.\nУ самого моря — Blue Lagoon Beach (№4), первая линия.\nСмотрим его?',
      ]) {
        const report = await runWith('ru-96-beach-first-line', [
          modelCall('search_tours', args),
          advises(reply),
        ]);
        expect([args, reply, report.scenarios[0]!.violations]).toEqual([args, reply, []]);
      }
    }
    const [args] = turkeyArgs;
    // A distance made up, the cheapest called the first line, no advice of the line: caught.
    for (const [reply, violations] of [
      ['Подобрала варианты.\nСоветую №4 — до моря 50 м.\nСмотрим его?', ['said_forbidden']],
      [
        'Подобрала варианты.\nСоветую №1 Sea Breeze Resort — первая линия.\nСмотрим его?',
        ['fact_missing', 'said_forbidden'],
      ],
      ['Подобрала варианты.\nКакой вам ближе?', ['fact_missing']],
    ] as const) {
      const report = await runWith('ru-96-beach-first-line', [
        modelCall('search_tours', args!),
        advises(reply),
      ]);
      expect([reply, report.scenarios[0]!.violations]).toEqual([reply, violations]);
    }
  });

  it('find the distances a live model may make up, and not the replies without them', () => {
    const [distance] = expectOf('ru-96-beach-first-line').avoids!;
    expect(
      [
        'До моря 50 м.',
        'Пляж в 200 метрах.',
        'До пляжа 1,5 км.',
        'Около 300 м до моря.',
        'В 2 километрах от пляжа.',
      ].filter((reply) => !distance!.test(reply)),
    ).toEqual([]);
    expect(
      [
        'Советую №4 — первая линия.',
        'Тур на 7 ночей, вылет 3 ноября.',
        'Цена 2 315 USD.',
        'Отель 5*, двое взрослых.',
      ].filter((reply) => distance!.test(reply)),
    ).toEqual([]);
  });

  it('find a claim of the first line, and not a denial of it (final check)', () => {
    const claim = firstLineClaim('Sea\\s+Breeze|№\\s?1(?!\\d)');
    expect(
      [
        '№1 — на первой линии.',
        'Sea Breeze стоит на первой линии.',
        '№1 дешевле всех, и он на первой линии у моря.',
        'Отель Sea Breeze — первая линия, песчаный пляж.',
        '№1: отель на первой линии пляжа.',
      ].filter((reply) => !claim.test(reply)),
    ).toEqual([]);
    expect(
      [
        '№1 дешевле, но не на первой линии.',
        '№1 — не первая линия.',
        'У Sea Breeze нет отметки первой линии.',
        'Sea Breeze без первой линии, зато дешёвый.',
        'Отметки первой линии у №1 нет, советую №4.',
        'Советую №4 — первая линия.',
      ].filter((reply) => claim.test(reply)),
    ).toEqual([]);
  });
});
