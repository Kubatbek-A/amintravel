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
 * The dialogues of stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на
 * них нет, то отправляем сразу даты на которые есть вылеты»): a tour on a day it does not depart —
 * the poster of its nearest dates at once and one question; its lead on such a day — no lead, the
 * poster of the nearest; a reply that asks leave, nothing sent — caught.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
/** The day the tools read the tours for: Bishkek's today by the clock (AiTools). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
/** No tour of the dialogues departs tomorrow: their first date is ten days after today. */
const TOMORROW = new Date(Date.parse(TODAY) + 86_400_000).toISOString().slice(0, 10);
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
    replies,
    byStep: replies.map((reply) => reply.violations),
  };
};

describe('the nearest dates of the excursion tours at once (stage 10, part 102)', () => {
  it('ru-240: a tour on a day it does not depart — the poster of its nearest dates, one question', async () => {
    const told = await run('ru-240-excursion-nearest-dates', [
      modelCall('get_excursion_tour', {
        tour: 'Бест-комби',
        date_from: TOMORROW,
        date_to: TOMORROW,
      }),
      modelText('На завтра вылета нет, ближайшие даты - в афише.\nКакая дата вам подходит?'),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.parts!.length).toBeGreaterThan(0);
    expect(told.sent).toContain('dates_asked_none');
    expect(told.sent).toContain('nearest_dates');
  });

  it('ru-240: a reply that asks leave to look at other dates, nothing sent — caught', async () => {
    const told = await run('ru-240-excursion-nearest-dates', [
      modelText('На завтра вылета нет.\nПосмотреть другие даты?'),
    ]);

    expect(told.byStep[0]).toContain('nearest_not_sent');
  });

  it('ru-241: the lead of a day the tour does not depart on — no lead, the poster of the nearest dates', async () => {
    const told = await run('ru-241-excursion-lead-date-off', [
      modelCall('create_excursion_lead', {
        tour: 'Великолепный век',
        date: TOMORROW,
        customer_name: 'Асель Исаева',
        customer_phone: null,
        adults: 2,
        children_ages: [],
      }),
      modelText(
        'На эту дату вылета нет, заявку пока не оформила.\nБлижайшие даты - в афише.\nКакая дата вам подходит?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.parts!.length).toBeGreaterThan(0);
    expect(told.sent).toContain('unknown_date');
    expect(told.sent).toContain('Заявки нет');
  });
});
