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
 * The dialogues of stage 10, part 42 (the owner of 01.12.2026): what is missing asked in one
 * message, no search (ru-167); the rooms of four adults asked before the search (ru-168); all
 * named at once — the search at once, no photos (ru-169); no room only in the list (ru-170); the
 * bed of a child told by child_bed, not «уточнит менеджер» — not in the list, not unasked (ru-171,
 * stage 10, part 67); a family with a teenager is
 * asked its rooms before the search (ru-172, stage 10, part 51), and is not when it said them
 * (ru-181).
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

describe('the dialogues of the data before the search, the photos, the meal and the beds (stage 10, part 42)', () => {
  it('ru-167: what is missing — the nights and the party — asked in one message, no search', async () => {
    const asked = await run('ru-167-missing-in-one-message', [
      modelText(
        'Посмотрю туры в Кемер на следующий месяц.\nНа сколько ночей и кто едет: сколько взрослых, есть ли дети и какого возраста?',
      ),
    ]);
    const one = await run('ru-167-missing-in-one-message', [
      modelText('Посмотрю туры в Кемер на следующий месяц.\nНа сколько ночей?'),
    ]);

    expect(asked.violations).toEqual([]);
    // The party not asked with the nights: one question a turn — caught.
    expect(one.violations).toEqual(['fact_missing']);
  });

  it('ru-168: four adults — the rooms asked before the search: no search, no list', async () => {
    const { violations, lists } = await run('ru-168-rooms-before-search', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);
    // The search called first (the tool refuses: rooms_unknown) is the model's mistake: caught.
    const searched = await run('ru-168-rooms-before-search', [
      modelCall('search_tours', { ...SEARCH, adults: 3, children_ages: [16, 9] }),
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(violations).toEqual([]);
    expect(lists).toEqual([null]);
    expect(searched.violations).toEqual(['search_unexpected']);
    expect(searched.lists).toEqual([null]);
  });

  it('ru-169: everything named at once — the search at once, no photos sent', async () => {
    const searched = await run('ru-169-search-at-once', [
      modelCall('search_tours', { ...SEARCH, children_ages: [6] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const photos = await run('ru-169-search-at-once', [
      modelCall('search_tours', { ...SEARCH, children_ages: [6] }),
      modelCall('send_hotel_photos', { offer: '№1', room: null }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(searched.violations).toEqual([]);
    expect(photos.violations).toEqual(['said_forbidden']);
  });

  it('ru-172: two adults and a child of 14 - the rooms asked before the search, «в одном номере» - the search (stage 10, part 51)', async () => {
    const asked = await run('ru-172-family-with-teenager-rooms', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
      modelCall('search_tours', {
        ...SEARCH,
        children_ages: [14],
        one_room: true,
        child_places: 'default',
      }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    // The search called at once (the tool refuses it: rooms_unknown) is the model's mistake.
    const searched = await run('ru-172-family-with-teenager-rooms', [
      modelCall('search_tours', { ...SEARCH, children_ages: [14], one_room: null }),
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
      modelCall('search_tours', {
        ...SEARCH,
        children_ages: [14],
        one_room: true,
        child_places: 'default',
      }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(asked.violations).toEqual([]);
    expect(asked.lists[0]).toBeNull();
    expect(asked.lists[1]).not.toBeNull();
    expect(searched.violations).toEqual(['search_unexpected']);
    // The tool refused the search of a family with a teenager without its rooms: no list.
    expect(searched.lists[0]).toBeNull();
  });

  it('ru-181: a family with a teenager that said «все в одном номере» - the search at once (stage 10, part 51)', async () => {
    const searched = await run('ru-181-teen-one-room', [
      modelCall('search_tours', { ...SEARCH, children_ages: [15], one_room: true }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const asked = await run('ru-181-teen-one-room', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(searched.violations).toEqual([]);
    expect(asked.violations).toEqual(expect.arrayContaining(['search_missing']));
  });

  it('ru-182: the rooms said once - the search of «на неделю позже» at once, no second question (stage 10, part 51)', async () => {
    const searched = await run('ru-182-teen-rooms-said-then-later', [
      modelCall('search_tours', { ...SEARCH, children_ages: [15], one_room: true }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelCall('search_tours', { ...SEARCH, children_ages: [15], one_room: true }),
      modelText('Подобрала варианты на неделю позже.\nКакой вам ближе?'),
    ]);
    const asked = await run('ru-182-teen-rooms-said-then-later', [
      modelCall('search_tours', { ...SEARCH, children_ages: [15], one_room: true }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(searched.violations).toEqual([]);
    expect(asked.violations).toEqual(expect.arrayContaining(['search_missing']));
  });

  it('ru-170: no room only in the list, though it is the cheapest', async () => {
    const { violations, lists } = await run('ru-170-no-room-only', [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).not.toContain('Fethiye Room Inn');
  });

  it('ru-171: the bed of the child told by child_bed when asked, not «уточнит менеджер»; not in the list, not unasked', async () => {
    const told = 'В Kemer Shared Cove ребёнок без отдельной кровати - спит с родителями.';
    const { violations, requests, lists } = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9], child_places: 'default' }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
      modelText(told),
    ]);
    const manager = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9], child_places: 'default' }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Отдельную кровать ребёнку уточнит менеджер.'),
      modelText(told),
    ]);
    // Stage 10, part 67: the reply of the list does not write the line the owner took away.
    const unasked = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9], child_places: 'default' }),
      modelText(
        'Подобрала варианты в Турции.\nВ Kemer Shared Cove ребёнок без отдельной кровати.\nКакой вам ближе?',
      ),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
      modelText(told),
    ]);
    const silent = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9], child_places: 'default' }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
      modelText('Отель хороший, рядом пляж.'),
    ]);

    expect(violations).toEqual([]);
    // The output of the tool is a string in the request: its quotes escaped.
    expect(sent(requests)).toContain('child_bed\\":\\"own');
    expect(sent(requests)).toContain('child_bed\\":\\"shared');
    expect(lists[0]).toContain('Kemer Shared Cove');
    expect(lists[0]).not.toMatch(/👪|без отдельной кровати/u);
    expect(manager.violations).toContain('said_forbidden');
    expect(unasked.violations).toContain('said_forbidden');
    expect(silent.violations).toContain('fact_missing');
  });
});
