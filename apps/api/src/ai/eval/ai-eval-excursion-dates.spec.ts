import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../../excursions/excursion-tours.js';
import { KOMBI_WINTER, VEK_WINTER } from '../../excursions/excursion-poster-texts.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';
import { evalExcursions } from './eval-world.js';

/*
 * The dialogues of stage 10, part 100 (the owner, 13.12.2026: «отправляет сразу про Новый год не
 * узнав дату. Также не отправляет фото туров и документы»; «Отправляет теперь документ а фото
 * нет»): the dates asked before the posters, «любые» — the nearest, the dates named at once — the
 * posters at once; no file promised that does not go; the poster and the PDF of a tour named with
 * the dates; its photo asked — the photo.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
/** The day the tools read the tours for: Bishkek's today by the clock (AiTools). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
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

const TOURS = evalExcursions(TODAY, true);
const tourOf = (name: string) => TOURS.find((tour) => tour.name === name)!;
/** The first date after today of the poster «Январь-март» of a tour. */
const january = (tour: ExcursionTourData): string => {
  const winter = tour.posters!.find((one) => one.title === 'Январь-март')!;
  return tour.dates.find(
    (one) =>
      one.departsOn >= winter.startsOn && one.departsOn <= winter.endsOn && one.departsOn > TODAY,
  )!.departsOn;
};
const JAN = january(tourOf('Великолепный век'));
const KOMBI_JAN = january(tourOf('Бест-комби'));
const NO_DATES = { country: 'Турция', date_from: null, date_to: null };
// Stage 10, part 102: the question of Turkey.
const KIND_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';
const DATES_QUESTION =
  'Это групповые туры с гидом по программе.\nТуры есть на Новый год и в январе-марте.\nНа какие даты вы смотрите?';
const ONE_QUESTION = 'Это групповые туры с гидом.\nКакой тур вам ближе?';

describe('the dates first, no file promised, the poster of a tour named (stage 10, part 100)', () => {
  it('ru-234: the owner’s dialogue — the dates asked before the posters, January’s posters, no PDF nor photo promised of a tour without them', async () => {
    const told = await run('ru-234-excursion-dates-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: JAN, date_to: JAN }),
      modelText('Это афиши на январь-март.\nКакой тур вам ближе?'),
      modelCall('get_excursion_tour', { tour: 'Стамбул - Каппадокия' }),
      // The model promises the PDF the tour has none of: the check asks it to write again.
      modelText('Отправляю подробную программу тура в PDF.'),
      modelCall('note_for_manager', {
        note: 'Клиент просит программу тура «Стамбул - Каппадокия» файлом',
      }),
      modelText(
        'В программе Стамбул и Каппадокия.\nПодробную программу файлом пришлёт менеджер.\nКакая дата вам удобна?',
      ),
      modelCall('note_for_manager', { note: 'Клиент просит фото тура «Стамбул - Каппадокия»' }),
      modelText('Фото этого тура пришлёт менеджер.\nКакая дата вам удобна?'),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    const [kind, dates, posters, document, photo] = told.replies;
    expect(kind!.list).toBeNull();
    // «Экскурсии»: nothing sent; the model read the periods there are.
    expect(dates!.list).toBeNull();
    expect(dates!.files).toBeUndefined();
    expect(told.sent).toContain('dates_unknown');
    expect(told.sent).toContain('«Новогодняя дата»');
    // «2 января»: the posters of January-March.
    expect(posters!.parts!.some((part) => part.startsWith(VEK_WINTER))).toBe(true);
    // The document of a tour without a PDF: written again, no file, the manager.
    expect(document!.tools).toEqual(['get_excursion_tour', 'reply_check', 'note_for_manager']);
    expect(document!.files).toBeUndefined();
    expect(told.sent).toContain('program_pdf: none');
    expect(photo!.files).toBeUndefined();
  });

  it('ru-234: the posters sent without the dates, a PDF promised twice — caught', async () => {
    const early = await run('ru-234-excursion-dates-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', { ...NO_DATES, any_dates: true }),
      modelText(ONE_QUESTION),
    ]);
    expect(early.byStep[1]).toContain('excursion_dates_missing');

    const promised = await run('ru-234-excursion-dates-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: JAN, date_to: JAN }),
      modelText('Это афиши на январь-март.\nКакой тур вам ближе?'),
      modelCall('get_excursion_tour', { tour: 'Стамбул - Каппадокия' }),
      modelText('Отправляю подробную программу тура в PDF.'),
      modelText('Отправляю подробную программу тура в PDF.'),
    ]);
    expect(promised.byStep[3]).toContain('file_promised');
  });

  it('ru-235: «любые» — the posters of the nearest dates; the dates asked once, no second question', async () => {
    const told = await run('ru-235-excursion-any-dates', [
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', { ...NO_DATES, any_dates: true }),
      modelText(ONE_QUESTION),
    ]);
    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.list).toBeNull();
    expect(told.replies[1]!.parts!.join('\n')).toContain('НОВОГОДНЯЯ ДАТА');

    // The model forgets any_dates: the question was asked — the nearest go all the same.
    const forgot = await run('ru-235-excursion-any-dates', [
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', NO_DATES),
      modelText(ONE_QUESTION),
    ]);
    expect(forgot.violations).toEqual([]);
    expect(forgot.replies[1]!.parts!.join('\n')).toContain('НОВОГОДНЯЯ ДАТА');
  });

  it('ru-236: the dates named with the choice — the posters at once; the document of a tour with a PDF goes', async () => {
    const winter = tourOf('Великолепный век').posters!.find((one) => one.title === 'Январь-март')!;
    const told = await run('ru-236-excursion-date-at-once', [
      modelCall('search_excursion_tours', {
        country: 'Турция',
        date_from: winter.startsOn,
        date_to: winter.endsOn,
      }),
      modelText(ONE_QUESTION),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText('Отправляю программу тура «Великолепный век».\nКакая дата вам удобна?'),
    ]);
    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.parts!.some((part) => part.startsWith(VEK_WINTER))).toBe(true);
    expect(told.replies[1]!.files).toEqual([
      expect.stringMatching(/^📄 PDF «Великолепный век - программа\.pdf»: https:\/\//u),
    ]);
  });

  it('ru-237: a tour named with the dates — its poster with the photo, the PDF; its photo asked — the photo again', async () => {
    const dates = { date_from: KOMBI_JAN, date_to: KOMBI_JAN };
    const told = await run('ru-237-excursion-tour-poster', [
      modelCall('get_excursion_tour', { tour: 'Бест-комби', ...dates }),
      modelText(
        'Это групповой тур с гидом по программе.\nОтправляю программу тура в PDF.\nНа какую дату оформить заявку?',
      ),
      modelCall('get_excursion_tour', { tour: 'Бест-комби', ...dates, photo: true }),
      modelText('Отправляю фото афиши.\nНа какую дату оформить заявку?'),
    ]);
    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    const [poster, photo] = told.replies;
    expect(poster!.parts![0]!.startsWith(KOMBI_WINTER)).toBe(true);
    expect(poster!.files).toEqual([
      expect.stringMatching(/^🖼️ Фото «Бест-комби - Январь-март\.jpg»: https:\/\//u),
      expect.stringMatching(/^📄 PDF «Бест-комби - программа\.pdf»: https:\/\//u),
    ]);
    expect(photo!.parts).toEqual([]);
    expect(photo!.files).toEqual([
      expect.stringMatching(/^🖼️ Фото «Бест-комби - Январь-март\.jpg»: https:\/\//u),
    ]);
  });
});
