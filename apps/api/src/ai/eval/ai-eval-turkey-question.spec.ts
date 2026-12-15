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
 * The dialogues of stage 10, part 102 (the owner, 2026-12-15: «когда спрашивают про турцию то надо
 * спрашивать точнее типо экскурсионный групповой тур по городам или рассмотреть только анталию»):
 * Turkey — the group tour by its cities or the hotel in Antalya asked; «Анталия» — the hotels, the
 * question never again; «Групповой» — the question of the dates of the tours (part 100).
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
  const replies = report.scenarios[0]!.replies ?? [];
  return {
    failure: report.scenarios[0]!.failure,
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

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
const TURKEY_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';

describe('the question of Turkey, more exact (stage 10, part 102)', () => {
  it('ru-238: Turkey — the group tour or the hotel in Antalya asked; «Анталия» — the hotels, never the question again', async () => {
    const told = await run('ru-238-turkey-question-antalya', [
      // A model that searches at once is stopped: the question of the country first.
      modelCall('search_tours', TURKEY),
      modelText(TURKEY_QUESTION),
      modelCall('search_tours', TURKEY),
      modelText('Подобрала отели в Анталии.\nКакой вам ближе?'),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.statuses[0]).toEqual(['rest_kind_unknown']);
    // The question of Turkey in the answer of the tool and in the line of the turn.
    expect(told.sent).toContain(TURKEY_QUESTION);
    expect(told.sent).toContain('В вопросе обязательно слова «экскурсионный групповой тур»');
    expect(told.statuses[1]).not.toContain('rest_kind_unknown');
    expect(told.lists[1]).not.toBeNull();
  });

  it('ru-239: «Групповой» — the dates of the tours asked, nothing sent', async () => {
    const told = await run('ru-239-turkey-question-group', [
      modelText(TURKEY_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      modelText(
        'Это групповые туры с гидом по программе.\nТуры есть на Новый год и в январе-марте.\nНа какие даты вы смотрите?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.lists[1]).toBeNull();
    expect(told.sent).toContain('dates_unknown');
  });
});
