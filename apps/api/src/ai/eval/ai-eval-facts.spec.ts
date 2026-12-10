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
 * The dialogues of stage 10, part 90 under the replies a live model may write: a question of
 * reference answered by find_facts from the sources (the room of the tour, the supplier's
 * description, the hotels of the last search by a sign), nothing found passed to the manager and
 * the second handing over; a fact said without the tool and a source named are caught.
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
const LISTED = 'Подобрала варианты в Турции.\nСоветую №1 - самый выгодный.\nКакой вам ближе?';
/** A reply after a check of what the tool gave. */
const replyAfter =
  (check: (output: Record<string, unknown>) => void, text: string) => (request: ModelRequest) => {
    check(lastOutput(request));
    return modelText(text);
  };
const facts = (input: {
  question: string;
  keywords: string[];
  scope: 'offers' | 'hotel' | 'last_search';
  offers?: string[] | null;
  hotel?: string | null;
}) =>
  modelCall('find_facts', {
    offers: null,
    list: null,
    hotel: null,
    ...input,
  });
const PARK_QUESTION = {
  question: 'Вход в парк бесплатный?',
  keywords: ['парк', 'вход', 'theme park', 'access'],
  scope: 'hotel' as const,
  hotel: 'Legend Park Hotel',
};

const PARK_REPLY = 'В номере Deluxe Room with Theme Park Access вход в тематический парк входит.';
const NONE_REPLY =
  'Точных сведений об этом у нас нет.\nВопрос передала менеджеру, он ответит в рабочее время.';

describe('the dialogues of the answers from the sources (stage 10, part 90)', () => {
  it('ru-211: the free entry to the park from the name of the room; said without find_facts or with its source — caught', async () => {
    const report = await runWith('ru-211-facts-room-park', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      facts(PARK_QUESTION),
      replyAfter((output) => {
        expect(output).toMatchObject({
          status: 'found',
          results: [
            {
              hotel: 'Legend Park Hotel',
              fragments: [{ source: 'room', text: 'Deluxe Room with Theme Park Access' }],
            },
          ],
        });
      }, PARK_REPLY),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);

    const unasked = await runWith('ru-211-facts-room-park', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelText('Да, по данным Booking вход в парк бесплатный.'),
    ]);
    expect(unasked.scenarios[0]!.violations).toEqual(['facts_missing', 'source_named']);
  });

  it('ru-212: «что за парк» from the description of the supplier, the source not named', async () => {
    const report = await runWith('ru-212-facts-park-description', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      facts({ ...PARK_QUESTION, question: 'Что за парк рядом?', keywords: ['парк', 'park'] }),
      replyAfter((output) => {
        const [result] = output['results'] as { fragments: { source: string; text: string }[] }[];
        expect(result!.fragments).toContainEqual(
          expect.objectContaining({
            source: 'operator_description',
            text: 'Отель стоит рядом с тематическим парком The Land of Legends.',
          }),
        );
      }, 'Рядом тематический парк The Land of Legends.\nВ нём аттракционы, аквапарк и вечернее шоу у озера.'),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);

    const named = await runWith('ru-212-facts-park-description', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      facts({ ...PARK_QUESTION, question: 'Что за парк рядом?', keywords: ['парк', 'park'] }),
      modelText('По описанию туроператора, рядом парк The Land of Legends.'),
    ]);
    expect(named.scenarios[0]!.violations).toEqual(['source_named']);
  });

  it('ru-213: nothing in the sources — to the manager with the term, the second question hands over; a «да» made up — caught', async () => {
    const atm = {
      question: 'Есть ли банкомат?',
      keywords: ['банкомат', 'ATM'],
      scope: 'offers' as const,
      offers: ['№1'],
    };
    const report = await runWith('ru-213-facts-none-manager', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      facts(atm),
      replyAfter((output) => {
        expect(output).toMatchObject({ status: 'none', grounded: false });
        expect(output['handed_over']).toBeUndefined();
        expect(output).toHaveProperty('reply_promise');
      }, NONE_REPLY),
      facts({ ...atm, question: 'Можно ли с собакой?', keywords: ['собака', 'животные', 'pets'] }),
      replyAfter((output) => {
        expect(output).toMatchObject({ status: 'none', handed_over: true });
      }, NONE_REPLY),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);

    const madeUp = await runWith('ru-213-facts-none-manager', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelText('Да, банкомат есть в лобби.'),
      modelText(NONE_REPLY),
    ]);
    expect(madeUp.scenarios[0]!.violations).toEqual([
      // The first: no find_facts, no manager, a «да».
      'facts_missing',
      'fact_missing',
      'said_forbidden',
      // The second: no find_facts, not handed over.
      'handoff_missing',
      'facts_missing',
    ]);
  });

  it('ru-214: the hotels of the last search with the entry to a park; nothing found where it is — caught', async () => {
    const sign = {
      question: 'Отели с бесплатным входом в парк',
      keywords: ['парк', 'theme park', 'вход', 'access'],
      scope: 'last_search' as const,
    };
    const report = await runWith('ru-214-facts-hotels-by-sign', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      facts(sign),
      replyAfter((output) => {
        expect(output).toMatchObject({
          status: 'found',
          hotels: [{ hotel: 'Legend Park Hotel', offer: '№4' }],
        });
      }, 'Вход в парк есть в Legend Park Hotel (№4): номер Deluxe Room with Theme Park Access.'),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);

    const missed = await runWith('ru-214-facts-hotels-by-sign', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      facts({ ...sign, keywords: ['аттракционы'] }),
      modelText('Среди найденных таких отелей нет.'),
    ]);
    expect(missed.scenarios[0]!.violations).toEqual(['facts_miss', 'fact_missing']);
  });
});
