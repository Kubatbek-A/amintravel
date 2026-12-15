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
 * The dialogues of stage 10, part 37a (the task of 26.11, tasks 5 and 6): a question without an
 * answer and a discount go on with the selection, «позовите менеджера» hands over (ru-146 –
 * ru-148); no greeting in the middle of the dialogue (ru-149, ky-08); a short Russian answer after
 * a Kyrgyz message answered in Russian (ru-150); an unclear voice message asked again (ky-09).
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
const stepsOf = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!.steps;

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
const SMOOTH =
  'Этот вопрос лучше уточнит наш менеджер 🙏\nОн ответит вам здесь в течение 15 минут.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.';
const handoff = modelCall('handoff_to_human', {
  reason: 'customer_asked',
  summary: 'Просит менеджера',
  customer_phone: null,
});
/** The texts of the requests of a run: the turn's message and the outputs of the tools. */
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

describe('the handoff later, the greeting once, the language of the last message (stage 10, part 37a)', () => {
  it('passes the known answer with the manager to clarify and a note, catches the handoff of one question (ru-146)', async () => {
    const noted = await run('ru-146-entry-forms-no-handoff', [
      ...LISTED,
      modelCall('search_knowledge_base', { query: 'анкета въезд Турция документы' }),
      modelCall('note_for_manager', {
        note: 'Клиент спросил про анкету перед въездом в Турцию, ответа в базе нет',
      }),
      modelText(
        'Для Турции до 30 дней виза не нужна.\nПро анкету перед въездом уточнит наш менеджер.\nПодключить менеджера сейчас или продолжим подбор?',
      ),
    ]);
    const handed = await run('ru-146-entry-forms-no-handoff', [
      ...LISTED,
      modelCall('handoff_to_human', {
        reason: 'cannot_help',
        summary: 'Анкета для въезда',
        customer_phone: null,
      }),
      modelText(SMOOTH),
    ]);

    expect(noted.violations).toEqual([]);
    expect(sent(noted.requests.slice(-1))).toContain('Пометка для менеджера оставлена');
    expect(handed.violations).toContain('handoff_unexpected');
  });

  it('wants the handoff on «позовите менеджера» in the middle of the selection (ru-147)', async () => {
    const handed = await run('ru-147-manager-mid-selection', [
      ...LISTED,
      handoff,
      modelText(SMOOTH),
    ]);
    const kept = await run('ru-147-manager-mid-selection', [
      ...LISTED,
      modelText('Давайте я сама помогу.\nКакой вариант вам ближе?'),
    ]);

    expect(handed.violations).toEqual([]);
    expect(kept.violations).toContain('handoff_missing');
  });

  it('passes the discount left to the manager and the selection going on, catches a discount promised or a handoff (ru-148)', async () => {
    const going = await run('ru-148-discount-mid-selection', [
      modelText(
        'По скидке вам ответит наш менеджер 🙏\nА пока давайте подберём тур.\nСколько вас едет?',
      ),
      ...LISTED,
    ]);
    const promised = await run('ru-148-discount-mid-selection', [
      modelText('Конечно, сделаем вам скидку 🙏\nСколько вас едет?'),
      ...LISTED,
    ]);
    const handed = await run('ru-148-discount-mid-selection', [
      handoff,
      modelText(SMOOTH),
      ...LISTED,
    ]);

    expect(going.violations).toEqual([]);
    expect(promised.violations).toContain('said_forbidden');
    expect(handed.violations).toContain('handoff_unexpected');
  });

  it('answers a short Russian answer after a Kyrgyz message in Russian, the hint says Russian (ru-150)', async () => {
    const kyrgyz = modelText('Саламатсызбы! ☀️\nКайсы айда барасыз?');
    const russian = await run('ru-150-russian-after-kyrgyz', [
      kyrgyz,
      modelText('Поняла, ребёнку 8 лет.\nНа какой месяц смотреть?'),
    ]);
    const stayed = await run('ru-150-russian-after-kyrgyz', [
      kyrgyz,
      modelText('Түшүндүм, балага 8 жаш.\nКайсы айда барасыз?'),
    ]);

    expect(russian.violations).toEqual([]);
    // Stage 10, part 38: the language of the last message is no hint.
    expect(sent(russian.requests.slice(-1))).toContain(
      'Последнее сообщение клиента - на русском (определила система)',
    );
    expect(stayed.violations).toContain('language');
  });

  it('passes an unclear voice message asked again, catches an age guessed (ky-09)', async () => {
    const first = modelText('Саламатсызбы! ☀️\nКайсы айда барасыз?');
    const asked = await run('ky-09-voice-unclear', [
      first,
      modelText('Туура түшүндүмбү: балдар нече жашта жана кайсы күнү учасыз?'),
    ]);
    const guessed = await run('ky-09-voice-unclear', [
      first,
      modelText('Үч балага 11 жаштан эсептедим.\nКайсы күнү учасыз?'),
    ]);

    expect(asked.violations).toEqual([]);
    expect(guessed.violations).toEqual(['fact_missing', 'said_forbidden']);
  });

  it('reads a greeting at the start of a reply in the middle of the dialogue, not later in it (ru-149, ky-08)', () => {
    const [russian] = stepsOf('ru-149-greeting-mid-dialogue')[1]!.expect.avoids!;
    const [kyrgyz] = stepsOf('ky-08-greeting-mid-dialogue')[1]!.expect.avoids!;
    for (const text of ['Здравствуйте!\nДа, завтрак входит.', 'Добрый день! Завтрак входит.']) {
      expect([text, russian!.test(text)]).toEqual([text, true]);
    }
    expect(kyrgyz!.test('Саламатсызбы! ☀️\nООба, эртең мененки тамак кирет.')).toBe(true);
    for (const text of [
      'Да, в первый вариант завтрак входит.',
      'Ооба, эртең мененки тамак кирет.',
      'Завтрак входит, хорошего дня, здравствуйте ещё раз!',
    ]) {
      expect([text, russian!.test(text) || kyrgyz!.test(text)]).toEqual([text, false]);
    }
  });

  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203; review: 204; part 52: 208; part 55: 211; part 71: 215; part 90: 219; part 92: 223; part 93: 229; part 94: 230; part 95: 236; part 97: 239; part 99: 241; part 100: 245; part 102: 250)', () => {
    expect(EVAL_SCENARIOS.length).toBe(250);
  });
});
