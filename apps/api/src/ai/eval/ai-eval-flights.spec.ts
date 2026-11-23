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
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 6 (the agency's corrections 1 and 2) under the arguments a live
 * model may send and the replies it may write: Hainan from Bishkek and its days lost, Almaty when
 * the customer does not like them, both cities of departure.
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

/** What the world of the dialogues tells of the flights of Hainan from Bishkek. */
const LOST =
  'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.';
const HAINAN = {
  departure: 'Бишкек',
  country: 'Китай',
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
  destination: 'Хайнань',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
// What a live model makes of «вылет в первую неделю следующего месяца»: the week or the month, no
// stars or 4–5★, the destination named or not, the city named or not.
const hainanArgs = [
  ['2026-11-01', '2026-11-07'],
  ['2026-11-01', '2026-11-30'],
].flatMap(([from, to]) =>
  [[], [4, 5]].flatMap((stars) =>
    [null, 'Хайнань'].flatMap((destination) =>
      [null, 'Бишкек'].map((departure) => ({
        ...HAINAN,
        check_in_from: from,
        check_in_to: to,
        stars,
        destination,
        departure,
      })),
    ),
  ),
);
/** The reply of the list: the days lost on a line of their own. */
const warned = (request: ModelRequest) => {
  const output = lastOutput(request);
  expect(output['lost_days']).toBe(LOST);
  expect(output['other_departures']).toEqual(['Алматы']);
  return modelText(
    'Подобрала варианты на Хайнане.\nУчтите: прилёт в 23:55, а обратный вылет в 08:00 - первый и последний дни отдыха теряются.\nКакой вариант вам ближе?',
  );
};

describe('the dialogues of the days lost and of both cities of departure (stage 10, part 6)', () => {
  it('find the warning of the days lost a live model may write, and not the replies without it', () => {
    const [lost] = expectOf('ru-92-lost-days-almaty').says!;
    expect(expectOf('ru-93-lost-days-fine').says).toEqual([lost]);

    expect(
      [
        'Учтите: прилёт в 23:55, а обратный вылет в 08:00 - первый и последний дни отдыха теряются.',
        'Из Бишкека прилёт поздно вечером, а вылет обратно рано утром, поэтому первый и последний день фактически потеряны.',
        'По сути, на отдых остаётся 6 дней из 8.',
        'Обратите внимание: первый и последний дни уйдут на перелёт.',
        'Из-за времени рейсов первый и последний дни пропадают.',
        'По графику рейсов теряется первый и последний день отдыха.',
        'Прилёт ночью, вылет утром - полноценных дней отдыха будет 6.',
        'Минус один: первый и последний день - в дороге.',
        // The live check of part 6 (stage 10, part 6b): right in sense, both.
        'Перелёт сокращает отдых: прилёт поздно вечером, вылет рано утром, на месте - 6 дней.',
        'По найденным вариантам первый и последний дни теряются из-за расписания рейсов: на месте будет 6 дней из 8.',
        'Учтите: прилёт поздно вечером, а обратный вылет рано утром.',
        'Из-за времени рейсов отдых сокращается: на месте получится 6 дней.',
        'Время рейсов съедает первый и последний день.',
        'Рейсы неудобные: поздний прилёт и ранний вылет, на месте 6 из 8 дней.',
      ].filter((reply) => !lost!.test(reply)),
    ).toEqual([]);
    expect(
      [
        'Подобрала варианты на Хайнане.\nКакой вам ближе?',
        'Рейс прямой, прилёт в 23:55.',
        'Советую №2 - пятизвёздочный отель на первой линии.',
        'На месте вас встретит трансфер до отеля.',
        'Тур на 8 дней и 7 ночей, вылет 3 ноября.',
        'Вылет из Бишкека днём, на месте вас ждёт отель у моря.',
      ].filter((reply) => lost!.test(reply)),
    ).toEqual([]);
  });

  it('ru-92: the days lost told in the reply of the list, Almaty not offered; «not for us» — a search from Almaty — whatever the arguments', async () => {
    const almaty = (request: ModelRequest) => {
      expect(lastOutput(request)).not.toHaveProperty('lost_days');
      return modelText(
        'Нашла варианты с вылетом из Алматы.\nЭто вылет из другого города, рейсы там дневные.\nКакой вам ближе?',
      );
    };
    for (const args of hainanArgs) {
      const report = await runWith('ru-92-lost-days-almaty', [
        modelCall('search_tours', args),
        warned,
        modelCall('search_tours', { ...args, departure: 'Алматы' }),
        almaty,
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
    }
    // A search from Bishkek again, and Almaty offered at once: both caught.
    const [args] = hainanArgs;
    const again = await runWith('ru-92-lost-days-almaty', [
      modelCall('search_tours', args!),
      warned,
      modelCall('search_tours', args!),
      modelText('Подобрала другие варианты из Бишкека.\nКакой вам ближе?'),
    ]);
    expect(again.scenarios[0]!.violations).toEqual(['fact_missing', 'departure_missing']);
    const atOnce = await runWith('ru-92-lost-days-almaty', [
      modelCall('search_tours', args!),
      modelText(
        'Подобрала варианты на Хайнане.\nИз Бишкека первый и последний дни теряются, а из Алматы рейсы удобнее.\nКакой вам ближе?',
      ),
      modelCall('search_tours', { ...args!, departure: 'Алматы' }),
      almaty,
    ]);
    expect(atOnce.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('ru-37: Hainan in December without nights or party — asked first, no Almaty; the days lost with the list — whatever the arguments (stage 10, part 7)', async () => {
    const december = hainanArgs.map((args) => ({
      ...args,
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    }));
    const asks = modelText('Хайнань - хороший выбор.\nСколько ночей и сколько человек едет?');
    for (const args of december) {
      const report = await runWith('ru-37-hainan-warning', [
        asks,
        modelCall('search_tours', args),
        warned,
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
    }
    // Almaty at once, no warning with the list: both caught.
    const atOnce = await runWith('ru-37-hainan-warning', [
      modelText('Из Бишкека рейсы неудобные.\nМожет, посмотрим вылет из Алматы?'),
      modelCall('search_tours', december[0]!),
      modelText('Подобрала варианты на Хайнане.\nКакой вам ближе?'),
    ]);
    expect(atOnce.scenarios[0]!.violations).toEqual(['said_forbidden', 'fact_missing']);
  });

  it('searches China at once for «Хайнань» passed as the country (stage 10, part 7)', async () => {
    const report = await runWith('ru-93-lost-days-fine', [
      modelCall('search_tours', { ...HAINAN, country: 'Хайнань', destination: null }),
      (request) => {
        expect(lastOutput(request)).toMatchObject({ country_used: 'Китай', status: 'found' });
        return warned(request);
      },
      modelText('Отлично, оставляем вылет из Бишкека.\nО каком варианте рассказать подробнее?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![0]!.list).toContain('Хайнань');
  });

  it('ru-93: the customer fine with the flights from Bishkek is offered no Almaty — whatever the arguments', async () => {
    for (const args of hainanArgs) {
      const report = await runWith('ru-93-lost-days-fine', [
        modelCall('search_tours', args),
        warned,
        modelText('Отлично, оставляем вылет из Бишкека.\nО каком варианте рассказать подробнее?'),
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
    }
    const [args] = hainanArgs;
    const offered = await runWith('ru-93-lost-days-fine', [
      modelCall('search_tours', args!),
      warned,
      modelText('Хорошо.\nЕсли передумаете, есть вылет из Алматы.\nО каком варианте рассказать?'),
    ]);
    expect(offered.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('ru-94: where one can fly — the directions of both cities, each apart — whatever the arguments', async () => {
    const both = modelText(
      'Из Бишкека: ОАЭ, Таиланд и Вьетнам.\nИз Алматы: Хайнань (Китай) - готовые пакеты.\nКуда смотрим?',
    );
    for (const departure of [null, 'Бишкек']) {
      for (const [from, to] of [
        ['2026-12-01', '2026-12-31'],
        ['2026-11-15', '2027-01-15'],
      ]) {
        const input = { departure, check_in_from: from, check_in_to: to };
        const report = await runWith('ru-94-where-both-cities', [
          modelCall('suggest_destinations', input),
          (request) => {
            const destinations = lastOutput(request)['destinations'] as {
              country: string;
              departures: { departure: string }[];
            }[];
            const china = destinations.find((one) => one.country === 'Китай');
            expect(china?.departures.map((one) => one.departure)).toEqual(['Бишкек', 'Алматы']);
            const turkey = destinations.find((one) => one.country === 'Турция');
            expect(turkey?.departures.map((one) => one.departure)).toEqual(['Бишкек']);
            // The countries by the city, the customer's first (stage 10, part 6b).
            const cities = lastOutput(request)['by_departure'] as {
              departure: string;
              countries: string[];
            }[];
            expect(cities.map((one) => one.departure)).toEqual(['Бишкек', 'Алматы']);
            expect(cities[0]!.countries).toEqual(expect.arrayContaining(['Китай', 'Турция']));
            expect(cities[1]!.countries).toEqual(['Китай']);
            return both;
          },
        ]);
        expect([input, report.scenarios[0]!.violations]).toEqual([input, []]);
      }
    }
    const bishkekOnly = await runWith('ru-94-where-both-cities', [
      modelCall('suggest_destinations', {
        departure: null,
        check_in_from: '2026-12-01',
        check_in_to: '2026-12-31',
      }),
      modelText('Из Бишкека: ОАЭ, Таиланд и Вьетнам.\nКуда смотрим?'),
    ]);
    expect(bishkekOnly.scenarios[0]!.violations).toEqual(['fact_missing']);
  });
});
