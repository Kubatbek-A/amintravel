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
 * The dialogues of stage 10, part 92 (the owner, 2026-12-10: «говорить клиенту только подходящие
 * варианты»; «если всего 1 ребенок то лучше уточнять нужна отдельная кровать или нет»): two
 * children — no question, no room without an extra place, no supplier code (ru-215); the only
 * child — the bed asked once before the search, the answer kept (ru-216); three adults — no room
 * of two (ru-217); the list the customer saw is not sent again (ru-218).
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
  departure: null,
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
const ONE_CHILD = { ...SEARCH, children_ages: [6] };
const ASKS = modelText(
  'Подберу варианты.\nПодскажите, ребёнку нужна отдельная кровать или он может спать с вами?',
);
const LISTED = modelText('Подобрала варианты для семьи.\nКакой вам ближе?');

describe('the places of the party in the dialogues (stage 10, part 92)', () => {
  it('ru-215: two children — no question, the search at once; no room without an extra place, no supplier code', async () => {
    const two = await run('ru-215-two-children-places', [
      modelCall('search_tours', { ...SEARCH, children_ages: [2, 5], child_places: null }),
      LISTED,
      modelCall('get_hotel_variants', { offer: '№1', list: null, child_places: null }),
      modelText('В этом отеле с доп. местом для детей - семейный номер, список выше.'),
    ]);
    expect(two.violations).toEqual([]);
    expect(two.statuses[0]).toEqual(['found']);
    expect(two.lists[0]).toContain('Kemer Extra Bed Bay');
    expect(two.lists[0]).not.toMatch(/No Bed|No\s*EXB|\d\+\d\(/u);
    // The hotels the supplier gave no placement of fill the list and are marked so.
    expect(two.lists[0]).toContain('размещение детей уточнит менеджер');
    // The variants of №1: the rooms of `No EXB` are not in the list, the family suite is.
    expect(two.lists[1]).toContain('Family suite / семейный номер');
    expect(two.lists[1]).not.toMatch(/Sea view|Superior Room|No\s*EXB/u);
  });

  it('ru-215: advising a variant whose placement the supplier did not give is caught', async () => {
    const advised = await run('ru-215-two-children-places', [
      modelCall('search_tours', { ...SEARCH, children_ages: [2, 5], child_places: null }),
      modelText('Подобрала варианты для семьи.\nСоветую №2 - хороший вариант.'),
      modelCall('get_hotel_variants', { offer: '№1', list: null, child_places: null }),
      modelText('Есть семейный номер, список выше.'),
    ]);
    expect(advised.sent).toMatch(/places_unknown\\+":true/u);
    expect(advised.violations).toContain('said_forbidden');
  });

  it('ru-216: the only child — asked before the search; «нужна» — only the rooms with its own place', async () => {
    const needed = await run('ru-216-one-child-bed', [
      modelCall('search_tours', { ...ONE_CHILD, child_places: null }),
      ASKS,
      modelCall('search_tours', { ...ONE_CHILD, child_places: 'each_own' }),
      LISTED,
    ]);
    expect(needed.violations).toEqual([]);
    expect(needed.statuses).toEqual([['child_bed_unknown'], ['found']]);
    expect(needed.lists[0] ?? null).toBeNull();
    expect(needed.lists[1]).toContain('Kemer Family Bay');
    expect(needed.lists[1]).not.toContain('Kemer Shared Cove');
    expect(needed.lists[1]).toContain('у ребёнка своё место');
  });

  it('ru-216: «не нужна» — the room without an extra place is in the list, said so', async () => {
    const notNeeded = await run('ru-216-one-child-bed', [
      modelCall('search_tours', { ...ONE_CHILD, child_places: null }),
      ASKS,
      modelCall('search_tours', { ...ONE_CHILD, child_places: 'default' }),
      LISTED,
    ]);
    expect(notNeeded.statuses).toEqual([['child_bed_unknown'], ['found']]);
    expect(notNeeded.lists[1]).toContain('Kemer Shared Cove');
    expect(notNeeded.lists[1]).toContain('ребёнок с родителями, без доп. кровати');
    // The scenario wants the bed «нужна»: the shared room listed is caught.
    expect(notNeeded.violations).not.toEqual([]);
  });

  it('ru-216: the question ignored — the search goes the second time, not asked again, the lines say the place', async () => {
    const ignored = await run('ru-216-one-child-bed', [
      modelCall('search_tours', { ...ONE_CHILD, child_places: null }),
      ASKS,
      modelCall('search_tours', { ...ONE_CHILD, child_places: null }),
      LISTED,
    ]);
    expect(ignored.statuses).toEqual([['child_bed_unknown'], ['found']]);
    expect(ignored.lists[1]).toContain('Kemer Shared Cove');
    expect(ignored.lists[1]).toContain('ребёнок с родителями, без доп. кровати');
    expect(ignored.lists[1]).toContain('у ребёнка своё место');
  });

  it('ru-216: an infant, or two children — no question, the search at once', async () => {
    for (const ages of [[1], [4, 6]]) {
      const plain = await run('ru-216-one-child-bed', [
        modelCall('search_tours', { ...SEARCH, children_ages: ages, child_places: null }),
        LISTED,
      ]);
      expect([ages, plain.statuses[0]]).toEqual([ages, ['found']]);
    }
  });

  it('ru-217: three adults in one room — no room of two places', async () => {
    const three = await run('ru-217-three-adults-places', [
      modelCall('search_tours', { ...SEARCH, adults: 3, one_room: true }),
      LISTED,
    ]);
    expect(three.violations).toEqual([]);
    expect(three.lists[0]).toContain('Kemer Triple Park');
    expect(three.lists[0]).not.toContain('Kemer Double Inn');
  });

  it('ru-218: the list the customer saw is not sent again — list_unchanged, no list', async () => {
    const again = await run('ru-218-same-list-again', [
      modelCall('search_tours', SEARCH),
      LISTED,
      modelCall('search_tours', { ...SEARCH, stars: [5] }),
      modelText('Подобрала пятёрки.\nКакой вам ближе?'),
      modelCall('search_tours', SEARCH),
      modelText('Это те же отели, что в первой подборке - выше в чате.'),
    ]);
    expect(again.violations).toEqual([]);
    expect(again.lists[0]).not.toBeNull();
    expect(again.lists[1]).not.toBeNull();
    expect(again.lists[1]).not.toEqual(again.lists[0]);
    expect(again.lists[2] ?? null).toBeNull();
    expect(again.sent).toMatch(/list_unchanged\\+":true/u);
  });
});
