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
 * bed of a child told by child_bed, not «уточнит менеджер» (ru-171).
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

  it('ru-168: four adults — the rooms asked before the search, the tool refusing one room', async () => {
    const { violations, requests } = await run('ru-168-rooms-before-search', [
      modelCall('search_tours', { ...SEARCH, adults: 3, children_ages: [16, 9] }),
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('rooms_unknown');
  });

  it('ru-169: everything named at once — the search at once, no photos', async () => {
    const searched = await run('ru-169-search-at-once', [
      modelCall('search_tours', { ...SEARCH, children_ages: [6] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const photos = await run('ru-169-search-at-once', [
      modelCall('search_tours', { ...SEARCH, children_ages: [6] }),
      modelText('Подобрала варианты в Турции.\nОтправляю фото отеля.\nКакой вам ближе?'),
    ]);

    expect(searched.violations).toEqual([]);
    expect(photos.violations).toEqual(['said_forbidden']);
  });

  it('ru-170: no room only in the list, though it is the cheapest', async () => {
    const { violations, lists } = await run('ru-170-no-room-only', [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).not.toContain('Fethiye Room Inn');
  });

  it('ru-171: the bed of the child told by child_bed, not «уточнит менеджер»', async () => {
    const { violations, requests } = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
    ]);
    const manager = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Отдельную кровать ребёнку уточнит менеджер.'),
    ]);

    expect(violations).toEqual([]);
    // The output of the tool is a string in the request: its quotes escaped.
    expect(sent(requests)).toContain('child_bed\\":\\"own');
    expect(manager.violations).toContain('said_forbidden');
  });
});
