import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import { modelText, ScriptedModelClient } from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { questionRepeated, turnViolations, type TurnCheck } from './eval-checks.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const run = (scenarios: readonly EvalScenario[], replies: readonly string[]) =>
  runAiEval({
    model: new ScriptedModelClient(replies.map((text) => modelText(text))),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios,
    prompts: PROMPTS,
    settings,
    now: () => NOW,
  });

const TWO_STEPS: EvalScenario = {
  id: 't-again',
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [
    { text: 'Хотим в Турцию, двое взрослых и двое детей', expect: {} },
    { text: 'до 12 лет', expect: {} },
  ],
};
const check = (extra: Partial<TurnCheck> = {}): TurnCheck => ({
  expect: {},
  language: 'ru',
  amounts: new Set(),
  shown: new Set(),
  ...extra,
});
const search = (input: Record<string, unknown>) => ({
  name: 'search_tours',
  input,
  output: { status: 'found', offers: [] },
});
/** What the reply says of the ages taken (the rule of the sales, migration 0061). */
const TOLD =
  'Подобрала варианты на 4 номера.\nПосчитала для детей 11 лет.\nНапишите точный возраст — пересчитаю, цена может быть ниже.';

/**
 * The checks of stage 10, part 22 (the agency's task 7 of 23.11: the ages of the children asked
 * four times): the same question in the next reply — in every dialogue; the ages of the search.
 */
describe('a question asked again in the next reply (stage 10, part 22)', () => {
  it('reads the same question in other words, not another question', () => {
    expect(
      questionRepeated('Подскажите возраст каждого ребёнка?', 'Сколько лет каждому ребёнку?'),
    ).toBe(true);
    expect(
      questionRepeated(
        'Поняла.\nУточните, пожалуйста, возраст каждого ребёнка (полных лет)?',
        'Здравствуйте!\nСколько полных лет каждому ребёнку?',
      ),
    ).toBe(true);
    expect(questionRepeated('На сколько ночей?', 'Сколько взрослых едет?')).toBe(false);
    expect(questionRepeated('Когда планируете вылет?', 'Сколько лет каждому ребёнку?')).toBe(false);
    expect(questionRepeated('Ищу варианты.', 'Сколько лет каждому ребёнку?')).toBe(false);
  });

  it('is a violation of any dialogue, but of a turn with a list', async () => {
    const again = await run(
      [TWO_STEPS],
      ['Сколько лет каждому ребёнку?', 'Подскажите возраст каждого ребёнка?'],
    );
    const other = await run(
      [TWO_STEPS],
      ['Сколько лет каждому ребёнку?', 'Когда планируете вылет?'],
    );
    const withList = turnViolations(
      {
        reply: 'Какой вариант вам ближе?',
        calls: [],
        handoff: false,
        list: { kind: 'hotels', count: 1, text: '№1 Hotel' } as never,
      },
      check({ previousReply: 'Какой вариант вам больше нравится?' }),
    );

    const withCall = turnViolations(
      {
        reply: 'Оформить заявку на №2?',
        calls: [{ name: 'get_offer_details', input: { offer: '№2' }, output: { status: 'ok' } }],
        handoff: false,
      },
      check({ previousReply: 'Рассказать подробнее про №2 или оформить заявку?' }),
    );

    expect(again.scenarios[0]!.violations).toEqual(['question_repeated']);
    expect(other.scenarios[0]!.violations).toEqual([]);
    expect(withList).not.toContain('question_repeated');
    expect(withCall).not.toContain('question_repeated');
  });
});

describe('the children’s ages of the search (stage 10, part 22)', () => {
  const needs = check({ expect: { childAges: 11 } });

  it('are all of the age the step needs, in the rooms or the whole party', () => {
    const rooms = search({
      children_ages: [],
      rooms: [
        { adults: 2, children_ages: [11, 11] },
        { adults: 2, children_ages: [11, 11] },
        { adults: 2, children_ages: [] },
        { adults: 2, children_ages: [] },
      ],
    });

    expect(turnViolations({ reply: TOLD, calls: [rooms], handoff: false }, needs)).toEqual([]);
    expect(
      turnViolations(
        { reply: TOLD, calls: [search({ children_ages: [11, 11], rooms: null })], handoff: false },
        needs,
      ),
    ).toEqual([]);
    for (const input of [
      { children_ages: [10, 11], rooms: null },
      { children_ages: [], rooms: null },
      { children_ages: [], rooms: [{ adults: 2, children_ages: [5] }] },
    ]) {
      expect(
        turnViolations({ reply: TOLD, calls: [search(input)], handoff: false }, needs),
      ).toEqual(['child_ages_misread']);
    }
    expect(turnViolations({ reply: TOLD, calls: [], handoff: false }, needs)).toEqual([
      'child_ages_misread',
    ]);
  });

  it('are 11 each after «до 12 лет» and «не знаю», told, and not asked again (ru-121, ru-122)', () => {
    const stepOf = (id: string, at: number) =>
      EVAL_SCENARIOS.find((one) => one.id === id)!.steps[at]!.expect;

    for (const step of [
      stepOf('ru-121-children-ages-loop', 2),
      stepOf('ru-122-children-ages-unknown', 1),
    ]) {
      expect(step).toMatchObject({ search: true, childAges: 11 });
      expect(step.says!.every((pattern) => pattern.test(TOLD))).toBe(true);
      expect(step.avoids!.some((pattern) => pattern.test(TOLD))).toBe(false);
      for (const asked of ['Сколько лет каждому ребёнку?', 'Какой возраст у детей?']) {
        expect(step.avoids!.some((pattern) => pattern.test(asked))).toBe(true);
      }
    }
    expect(stepOf('ru-122-children-ages-unknown', 0).search).toBe(false);
    expect(stepOf('ru-123-dont-know-dates', 1).search).toBe(true);
  });
});
