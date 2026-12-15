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
import { evalExcursions } from './eval-world.js';

/*
 * The dialogues of stage 10, part 97 (the owner: «Куда лучше добавить все эти туры чтобы бот их
 * тоже продавал? И заранее спрашивал какой они тур хотят если клиент сказал про турцию?»; «1. Про
 * доплаты надо обяз писать. 2. Задавать все кто хочет в турцию. 3. Партнеров не называть»):
 * Turkey with the dates and the party — the kind of the rest asked first, search_tours stopped
 * until then; the excursion tours listed by the code with the price from, the fee and the manager;
 * the program by the tool; the tour and the date — a lead; another country, or the hotel said —
 * no question; a date passed never named.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
/** The day the tools read the tours for: Bishkek's today by the clock (AiTools). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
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
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const VEK = evalExcursions(TODAY).find((tour) => tour.name === 'Великолепный век')!;
const FIRST = VEK.dates.find((one) => one.departsOn > TODAY)!;
const PAST = VEK.dates.find((one) => one.departsOn < TODAY)!;
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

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

// Stage 10, part 102: the question of Turkey.
const KIND_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';

describe('the excursion tours in the dialogues (stage 10, part 97)', () => {
  it('ru-230: Turkey with the dates and the party — the kind asked first; the tours, the program, the lead', async () => {
    const told = await run('ru-230-excursion-kind-first', [
      // A model that searches at once is stopped: the question first.
      modelCall('search_tours', TURKEY),
      modelText(KIND_QUESTION),
      // The customer named the start of the next month (stage 10, part 100: the dates go to the tool).
      modelCall('search_excursion_tours', {
        country: 'Турция',
        date_from: FIRST.departsOn,
        date_to: FIRST.departsOn,
      }),
      modelText(
        'Это групповые туры по городам с гидом.\nЦены от, на человека при двухместном размещении, точную сумму и места подтвердит менеджер.\nКакой тур вам ближе?',
      ),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText('В программе Стамбул, Троя, Памуккале и Анталия.\nВ Памуккале - травертины.'),
      modelCall('create_excursion_lead', {
        tour: 'Великолепный век',
        date: FIRST.departsOn,
        customer_name: 'Асель Исаева',
        customer_phone: null,
        adults: 2,
        children_ages: [],
      }),
      modelText(
        `Заявка оформлена: Великолепный век, вылет ${dayText(FIRST.departsOn)}, от 499 USD на человека.\nДоплата по прилёте 250-300 $ с взрослого.\nТочную сумму подтвердит менеджер.`,
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.statuses).toEqual([
      ['rest_kind_unknown'],
      ['search_excursion_tours'],
      ['get_excursion_tour'],
      ['create_excursion_lead'],
    ]);
    expect(told.lists[1]).toContain('🗺️ Экскурсионные туры: Турция');
    expect(told.lists[1]).toContain(`📅 ${dayText(FIRST.departsOn)} - от 499 USD`);
    expect(told.lists[1]).toContain('❗ Обязательная доплата по прилёте: 250-300 $');
    expect(told.lists[1]).toContain('Точную сумму и наличие мест подтвердит менеджер');
    expect(told.lists[1]).not.toContain(dayText(PAST.departsOn));
    expect(told.sent).not.toMatch(/Наследие Турции/u);
    expect(told.violations).toEqual([]);
  });

  it('ru-230: a reply that skips the question, and one that names a date passed, are caught', async () => {
    const skipped = await run('ru-230-excursion-kind-first', [
      modelText('Подскажите бюджет, пожалуйста.'),
    ]);
    expect(skipped.byStep[0]).toContain('rest_kind_missing');

    const past = await run('ru-230-excursion-kind-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      // The check of the dates asks once to write it again: the same reply goes.
      modelText(`Есть ещё вылет ${dayText(PAST.departsOn)}.\nКакой тур вам ближе?`),
      modelText(`Есть ещё вылет ${dayText(PAST.departsOn)}.\nКакой тур вам ближе?`),
    ]);
    expect(past.byStep[1]).toContain('past_date_named');
  });

  it('ru-231: another country of the world with tours of Turkey — no question, the search goes', async () => {
    const told = await run('ru-231-excursion-other-country', [
      modelCall('search_tours', { ...TURKEY, departure: 'Алматы', country: 'Таиланд' }),
      modelText('Подобрала варианты в Таиланд.\nКакой вам ближе?'),
    ]);

    expect(told.statuses[0]).not.toContain('rest_kind_unknown');
    expect(told.violations).not.toContain('rest_kind_unexpected');
    expect(told.violations).not.toContain('search_missing');
  });

  it('ru-232: the sea and the hotel said — no question; asked all the same — caught', async () => {
    const told = await run('ru-232-excursion-hotel-said', [
      modelCall('search_tours', { ...TURKEY, meals: ['AI'] }),
      modelText('Подобрала отели всё включено.\nКакой вам ближе?'),
    ]);
    expect(told.statuses[0]).not.toContain('rest_kind_unknown');
    expect(told.violations).not.toContain('rest_kind_unexpected');

    const asked = await run('ru-232-excursion-hotel-said', [modelText(KIND_QUESTION)]);
    expect(asked.byStep[0]).toContain('rest_kind_unexpected');
  });
});
