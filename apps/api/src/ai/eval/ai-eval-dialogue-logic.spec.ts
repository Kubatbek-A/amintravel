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
 * The dialogues of stage 10, part 93 (the owner's dialogues of 2026-12-10): the airline of the
 * Emirates is not carried to Turkey in silence (ru-219); «неделя» found as 6 nights — said
 * (ru-220); nothing within the budget — the cheapest, said (ru-221); «а ещё какие?» — the hotels
 * the customer did not see (ru-222).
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
  const replies = report.scenarios[0]!.replies!;
  return {
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const SEARCH = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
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
const EMIRATES = { ...SEARCH, country: 'ОАЭ', airline: 'Air Arabia' };
const LISTED = modelText('Подобрала варианты.\nКакой вам ближе?');

const LEAD = modelCall('create_lead', {
  offer: '№1',
  list: null,
  customer_name: 'Асель',
  accepted_price: null,
  children_ages_assumed: null,
  customer_phone: null,
});
const DONE = modelText('Заявка оформлена 🙌\nМенеджер свяжется с вами здесь.');
const TOLD = modelText(
  'В Турции на Air Arabia туров нет - показала без авиакомпании.\nКакой вам ближе?',
);

describe('the logic of the dialogue (stage 10, part 93)', () => {
  it('ru-219: the airline of the Emirates carried to Turkey — the code searches without it, said; silence caught', async () => {
    const silent = await run('ru-219-place-changed-airline', [
      modelCall('search_tours', EMIRATES),
      LISTED,
      modelCall('search_tours', { ...SEARCH, airline: 'Air Arabia' }),
      LISTED,
    ]);
    expect(silent.statuses).toEqual([['found'], ['found']]);
    expect(silent.lists[1]).toContain('Sea Breeze Resort');
    expect(silent.sent).toMatch(/relaxed\\+":\[\\+"airline\\+"\]/u);
    expect(silent.sent).toMatch(/carried_over\\+":\[\\+"airline\\+",\\+"nights\\+"\]/u);
    expect(silent.violations).toEqual(['difference_silent']);

    const told = await run('ru-219-place-changed-airline', [
      modelCall('search_tours', EMIRATES),
      LISTED,
      modelCall('search_tours', { ...SEARCH, airline: 'Air Arabia' }),
      TOLD,
    ]);
    expect(told.violations).toEqual([]);
  });

  it('ru-219: the model drops the airline itself — nothing relaxed, nothing to say', async () => {
    const fresh = await run('ru-219-place-changed-airline', [
      modelCall('search_tours', EMIRATES),
      LISTED,
      modelCall('search_tours', { ...SEARCH, airline: null }),
      LISTED,
    ]);
    expect(fresh.violations).toEqual([]);
    expect(fresh.sent).not.toMatch(/relaxed\\+":/u);
  });

  it('ru-219: the airline kept where Turkey has it — filter_carried', async () => {
    const kept = await run('ru-219-place-changed-airline', [
      modelCall('search_tours', EMIRATES),
      LISTED,
      modelCall('search_tours', { ...SEARCH, charter_only: true }),
      LISTED,
    ]);
    expect(kept.statuses[1]).toEqual(['found']);
    expect(kept.violations).toContain('filter_carried');
  });

  it('ru-220: «неделя» — nothing of 7 nights, 6 shown: the offers say how they differ, the reply must', async () => {
    const week = (reply: string) =>
      run('ru-220-week-six-nights', [
        modelCall('search_tours', SEARCH),
        modelCall('search_tours', { ...SEARCH, nights_from: 6, nights_to: 6 }),
        modelText(reply),
      ]);
    const silent = await week('Подобрала варианты на неделю.\nКакой вам ближе?');
    expect(silent.statuses[0]).toEqual(['nothing_found', 'found']);
    expect(silent.sent).toMatch(/differs\\+":\[\\+"6 ноч\., а просили 7 ноч\.\\+"\]/u);
    expect(silent.violations).toEqual(
      expect.arrayContaining(['difference_silent', 'fact_missing']),
    );
    const told = await week(
      'На 7 ночей туров нет, нашла на 6 ночей вместо недели.\nКакой вам ближе?',
    );
    expect(told.violations).toEqual([]);
  });

  it('ru-221: nothing within the budget — the cheapest without it, budget_none_fit; the reply says the budget', async () => {
    const budget = { ...SEARCH, budget_max: 500, budget_currency: 'USD' };
    const told = await run('ru-221-budget-none-fit', [
      modelCall('search_tours', budget),
      modelText('В бюджет 500 долларов туров нет, показала самые недорогие.\nКакой вам ближе?'),
    ]);
    expect(told.statuses[0]).toEqual(['found']);
    expect(told.sent).toMatch(/budget_none_fit\\+":true/u);
    expect(told.lists[0]).toContain('Sea Breeze Resort');
    expect(told.violations).toEqual([]);
    const silent = await run('ru-221-budget-none-fit', [modelCall('search_tours', budget), LISTED]);
    expect(silent.violations).toEqual(expect.arrayContaining(['difference_silent']));
  });

  it('ru-222: «а ещё какие?» — the hotels not seen; none left — no_more_hotels, no list', async () => {
    const MORE = modelCall('search_tours', { ...SEARCH, more_hotels: true });
    const more = await run('ru-222-more-hotels', [
      modelCall('search_tours', SEARCH),
      LISTED,
      MORE,
      modelText('Вот ещё отели.\nКакой вам ближе?'),
      MORE,
      modelText('Других отелей на эти даты нет.\nКакой из показанных вам ближе?'),
    ]);
    expect(more.violations).toEqual([]);
    expect(more.statuses).toEqual([['found'], ['found'], ['no_more_hotels']]);
    const names = (list: unknown) =>
      [
        ...String((list as { text?: string } | null)?.text ?? list).matchAll(/^№\d+ (.+?) \d\*/gmu),
      ].map((match) => match[1]);
    const first = names(more.lists[0]);
    const second = names(more.lists[1]);
    expect(first).toHaveLength(2);
    expect(second.length).toBeGreaterThan(0);
    expect(second.filter((hotel) => first.includes(hotel))).toEqual([]);
    expect(more.lists[2] ?? null).toBeNull();
  });

  it('ru-223: «Давайте №1» — the name asked, then the lead; more of the search instead is asked again, then handed over', async () => {
    const asked = await run('ru-223-consent-lead', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelText('Отличный выбор!\nКак к вам обращаться?'),
      LEAD,
      DONE,
    ]);
    expect(asked.violations).toEqual([]);

    const rewritten = await run('ru-223-consent-lead', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelText('Отличный выбор! Могу подобрать ещё похожие варианты.'),
      modelText('Отличный выбор!\nКак к вам обращаться?'),
      LEAD,
      DONE,
    ]);
    expect(rewritten.violations).toEqual([]);
    expect(rewritten.sent).toMatch(/клиент согласился на вариант, а заявки нет/u);

    const ignored = await run('ru-223-consent-lead', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelText('Отличный выбор! Детали уточнит менеджер.'),
      modelText('Отличный выбор! Детали уточнит менеджер.'),
    ]);
    expect(ignored.violations).toEqual(
      expect.arrayContaining(['consent_unanswered', 'handoff_unexpected']),
    );
  });

  it('ru-224: the date of the variant as it is; a date of nothing — asked again, then date_unknown', async () => {
    const right = await run('ru-224-date-of-variant', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelText('Вылет 02.11, обратно 09.11.'),
    ]);
    expect(right.violations).toEqual([]);

    const fixed = await run('ru-224-date-of-variant', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelText('Вылет 31 октября, обратно 7 ноября.'),
      modelText('Вылет 02.11, обратно 09.11.'),
    ]);
    expect(fixed.violations).toEqual([]);
    expect(fixed.sent).toMatch(/31\.10/u);

    const wrong = await run('ru-224-date-of-variant', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelText('Вылет 31 октября, обратно 7 ноября.'),
      modelText('Вылет 31 октября, обратно 7 ноября.'),
    ]);
    expect(wrong.violations).toEqual(['date_unknown']);
  });
});
