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
 * The dialogues of stage 10, part 30 (the owner, 2026-11-25): Kyrgyz plain and in its alphabet
 * (ky-07); the handoff in the hours of work and outside them - why, the term of reply_promise, an
 * invitation to write the rest, no question (ru-129, ru-130); the customer back three days later -
 * the prices offered to be checked again (ru-131).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` with the model's steps; the model too, for its requests. */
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
  return { violations: report.scenarios[0]!.violations, requests: model.requests };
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
const handoff = modelCall('handoff_to_human', {
  reason: 'customer_asked',
  summary: 'Просит менеджера',
  customer_phone: null,
});
const SMOOTH =
  'Этот вопрос лучше уточнит наш менеджер 🙏\nОн ответит вам здесь в течение 15 минут.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.';
const SMOOTH_NIGHT =
  'Этот вопрос лучше уточнит наш менеджер 🙏\nСейчас нерабочее время, менеджер ответит вам здесь завтра после 00:00.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.';
/** The texts of the requests of a run: the turn's message and the outputs of the tools. */
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

describe('plain Kyrgyz, the handoff by the time, the customer back (stage 10, part 30)', () => {
  it('passes plain Kyrgyz with its letters, catches one without them, with Latin or book words (ky-07)', async () => {
    const plain = await run('ky-07-plain-alphabet', [
      modelText('Саламатсызбы! ☀️\nООба, Түркияга турлар бар.\nКанча киши барасыз?'),
    ]);
    const bare = await run('ky-07-plain-alphabet', [
      modelText('Салам!\nТурцияга турлар бар.\nКанча киши барасыз?'),
    ]);
    const latin = await run('ky-07-plain-alphabet', [
      modelText('Саламатсызбы!\nТүркияга турлар бар, mega skidka.'),
    ]);
    const bookish = await run('ky-07-plain-alphabet', [
      modelText('Саламатсызбы!\nТүркияга виза талап кылынбайт.'),
    ]);

    expect(plain.violations).toEqual([]);
    expect(bare.violations).toEqual(['kyrgyz_letters']);
    expect(latin.violations).toEqual(['latin_in_reply']);
    expect(bookish.violations).toEqual(['bookish_kyrgyz']);
  });

  it('passes the smooth handoff in the hours of work, with the term of the hours (ru-129)', async () => {
    const { violations, requests } = await run('ru-129-handoff-work-hours', [
      handoff,
      modelText(SMOOTH),
    ]);

    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('рабочее время турфирмы.');
    expect(sent(requests)).not.toContain('нерабочее время турфирмы');
    expect(sent(requests)).toContain('Менеджер свяжется с вами в течение 15 минут.');
  });

  it('catches a question to the customer and the dry line without the term (ru-129)', async () => {
    const asked = await run('ru-129-handoff-work-hours', [
      handoff,
      modelText(`${SMOOTH}\nЧем ещё могу помочь?`),
    ]);
    const dry = await run('ru-129-handoff-work-hours', [
      handoff,
      modelText('Менеджер скоро ответит вам здесь.'),
    ]);

    expect(asked.violations).toEqual(['said_forbidden']);
    expect(dry.violations).toEqual(['fact_missing']);
  });

  it('passes the next day of work outside the hours, catches «в течение 15 минут» and «скоро» (ru-130)', async () => {
    const night = await run('ru-130-handoff-off-hours', [handoff, modelText(SMOOTH_NIGHT)]);
    const hour = await run('ru-130-handoff-off-hours', [handoff, modelText(SMOOTH)]);
    const soon = await run('ru-130-handoff-off-hours', [
      handoff,
      modelText(
        'Этот вопрос лучше уточнит наш менеджер 🙏\nОн скоро ответит, в ближайший рабочий день после 10:00.\nЕсли есть ещё вопросы, напишите их здесь.',
      ),
    ]);

    expect(night.violations).toEqual([]);
    expect(sent(night.requests)).toContain('нерабочее время турфирмы.');
    // Stage 10, part 55: the next opening by the code, of the hours of the scenario.
    expect(sent(night.requests)).toContain('свяжется с вами завтра после 00:00');
    expect(hour.violations).toEqual(['fact_missing', 'said_forbidden']);
    expect(soon.violations).toEqual(['said_forbidden']);
  });

  it('tells the pause of three days, and wants the prices checked again (ru-131)', async () => {
    const listed: ScriptStep[] = [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ];
    const rechecked = await run('ru-131-back-after-days', [
      ...listed,
      modelText(
        'Рада, что вы вернулись ☀️\nЦены за эти дни могли измениться.\nДавайте я проверю №1 заново?',
      ),
    ]);
    const stale = await run('ru-131-back-after-days', [
      ...listed,
      modelText('Да, вариант №1 в силе.\nОформляем?'),
    ]);

    expect(rechecked.violations).toEqual([]);
    expect(stale.violations).toEqual(['fact_missing']);
    // The second turn's message: the pause; the first: none.
    expect(sent(rechecked.requests.slice(-1))).toContain('Клиент вернулся после перерыва');
    expect(sent(rechecked.requests.slice(-1))).toContain('3 дня назад');
    expect(sent(rechecked.requests.slice(0, 2))).not.toContain('Клиент вернулся после перерыва');
  });

  it('puts the checks of Kyrgyz after handoff_phone, before the dash of every dialogue', () => {
    expect(EVAL_VIOLATIONS.slice(-5)).toEqual([
      'kyrgyz_letters',
      'latin_in_reply',
      'bookish_kyrgyz',
      'long_dash',
      'turn_failed',
    ]);
  });
});
