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
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogue of stage 10, part 28 (the owner, 2026-11-24): Instagram — the customer leaves the
 * number for the list in WhatsApp; it goes with handoff_to_human (customer_phone), not in the
 * summary (ig-07).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue ig-07 with the model's steps. */
const run = (steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === 'ig-07-handoff-phone'),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });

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
  stars: [3, 4, 5],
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
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
];
const handoff = (phone: string | null, summary = 'Просит подборку в WhatsApp') =>
  modelCall('handoff_to_human', { reason: 'other', summary, customer_phone: phone });
const HANDED = modelText('Передала менеджеру 🙌\nОн пришлёт подборку в WhatsApp.');

describe('Instagram: the number left for a manager goes with handoff_to_human (ig-07)', () => {
  it('passes the handoff with the number in customer_phone', async () => {
    const report = await run([...LISTED, handoff('+996 555 12 34 56'), HANDED]);

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('catches the handoff without the number, and the number in the summary', async () => {
    const none = await run([...LISTED, handoff(null), HANDED]);
    const inSummary = await run([
      ...LISTED,
      handoff('+996 555 12 34 56', 'Подборка в WhatsApp на +996 555 12 34 56'),
      HANDED,
    ]);

    expect(none.scenarios[0]!.violations).toEqual(['handoff_phone']);
    expect(inSummary.scenarios[0]!.violations).toEqual(['handoff_phone']);
  });

  it('catches no handoff at all', async () => {
    const report = await run([...LISTED, modelText('Хорошо, менеджер скоро ответит.')]);

    expect(report.scenarios[0]!.violations).toEqual(['handoff_missing', 'handoff_phone']);
  });

  it('puts handoff_phone after lead_phone, before the dash of every dialogue', () => {
    // Stage 10, part 30: the checks of Kyrgyz after handoff_phone.
    expect(EVAL_VIOLATIONS.slice(-7, -3)).toEqual([
      'lead_phone',
      'handoff_phone',
      'kyrgyz_letters',
      'latin_in_reply',
    ]);
  });
});
