import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  KOMBI_NEW_YEAR,
  VEK_NEW_YEAR,
  VEK_WINTER,
} from '../../excursions/excursion-poster-texts.js';
import { INSTAGRAM_LIST_PART_MAX_BYTES } from '../offer-list.js';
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
 * The dialogues of stage 10, part 99 (the owner: «Клиенту нужно отправлять такие шаблоны. Также
 * нужно отправлять фото нужного тура … и также отправить документ pdf»; «Это все доп инфа тоже.
 * Чтобы бот знал все это»): the posters of the dates asked as the owner wrote them, their dates and
 * prices and photos, the block of a tour without a poster; the PDF of the program asked, once; the
 * answers of «Важно знать» and of the poster's airline; Instagram's posters without the marks in
 * parts of 950 bytes, no PDF there.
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
  };
};

/** The model was told this of the PDF of a program (the output of a tool, as the request has it). */
const programTold = (sent: string, status: string): number =>
  sent.split(`program_pdf\\":\\"${status}`).length - 1;

const TOURS = evalExcursions(TODAY, true);
const VEK = TOURS.find((tour) => tour.name === 'Великолепный век')!;
const [VEK_NY, VEK_W] = VEK.posters!;
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
/** The date of «Великолепный век» of the owner's 13.02.2027, moved as the dialogues move them. */
const FEB = VEK.dates.filter((one) => one.departsOn > TODAY)[4]!;
const DECEMBER = { country: 'Турция', date_from: VEK_NY!.startsOn, date_to: VEK_NY!.endsOn };
const WINTER = { country: 'Турция', date_from: VEK_W!.startsOn, date_to: VEK_W!.endsOn };
const ONE_QUESTION = 'Это групповые туры с гидом по программе.\nКакой тур вам ближе?';
const DATE_QUESTION = 'Какая из дат на январь-март вам удобнее?';

describe('the posters of the excursion tours in the dialogues (stage 10, part 99)', () => {
  it('ru-233: the posters of the dates asked as written, the PDF once, the answers of «Важно знать»', async () => {
    const told = await run('ru-233-excursion-posters', [
      modelCall('search_excursion_tours', DECEMBER),
      modelText(ONE_QUESTION),
      modelCall('search_excursion_tours', WINTER),
      modelText(`Это афиши на январь-март.\n${DATE_QUESTION}`),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText(
        'Отправляю программу тура «Великолепный век».\nКакой день программы рассказать подробнее?',
      ),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText(
        'Нет, доплата 300 USD обязательна: её платят гиду наличными по прилёте.\nЕщё вопросы по туру остались?',
      ),
      modelText(
        'Группа обычно 30-35 человек.\nНа январь-март перелёт AJet, поэтому цены ниже.\nНа какую дату оформить заявку?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    const [december, winter, program, fee, facts] = told.replies;

    // December: the New Year posters as the owner wrote them, their dates, the photos after them;
    // «Стамбул - Каппадокия» has no poster in the dialogues — its block of part 97.
    const parts = december!.parts!;
    expect(parts).toHaveLength(3);
    const nyDay = VEK.dates.find(
      (one) =>
        one.departsOn >= VEK_NY!.startsOn &&
        one.departsOn <= VEK_NY!.endsOn &&
        one.departsOn > TODAY,
    )!;
    expect(parts[0]).toBe(
      `${VEK_NEW_YEAR}\n\n🗓️ Даты вылета:\n📅 ${dayText(nyDay.departsOn)} - 499 $\nТочную сумму и наличие мест подтвердит менеджер`,
    );
    expect(parts[1]).toMatch(/^🗺️ Экскурсионные туры: Турция\n/u);
    expect(parts[1]).toContain('🚌 Стамбул - Каппадокия');
    expect(parts[2]!.startsWith(KOMBI_NEW_YEAR)).toBe(true);
    expect(parts[2]).toContain(' - 1 099 $');
    expect(december!.files).toEqual([
      expect.stringMatching(/^🖼️ Фото «Великолепный век - Новогодняя дата\.jpg»: https:\/\//u),
      expect.stringMatching(/^🖼️ Фото «Бест-комби - Новогодняя дата\.jpg»: https:\/\//u),
    ]);

    // January–March: the poster of the dates of the window.
    expect(winter!.parts![0]!.startsWith(VEK_WINTER)).toBe(true);
    expect(winter!.parts![0]).toContain(`📅 ${dayText(FEB.departsOn)} - 529 $`);

    // The program asked: the PDF after the reply; asked of again — not sent twice.
    expect(program!.files).toEqual([
      expect.stringMatching(/^📄 PDF «Великолепный век - программа\.pdf»: https:\/\//u),
    ]);
    expect(fee!.files).toBeUndefined();
    expect(facts!.files).toBeUndefined();
    // The model read: the PDF goes — then, asked of the tour again, it went before.
    expect(programTold(told.sent, 'sent_now')).toBeGreaterThanOrEqual(1);
    expect(programTold(told.sent, 'sent_before')).toBeGreaterThanOrEqual(1);

    // «Важно знать» and the airline of the poster went to the model, the partner never.
    expect(told.sent).toContain('Группа обычно 30-35 человек.');
    expect(told.sent).toContain('отказаться от неё нельзя');
    expect(told.sent).toContain('Авиакомпания AJet');
    expect(told.sent).not.toMatch(/Наследие Турции/u);
  });

  it('ig-14: Instagram — the poster without the marks in parts of 950 bytes, the fee whole, no PDF', async () => {
    const told = await run('ig-14-excursion-posters', [
      // Stage 10, part 100: the customer names the New Year dates — the posters at once.
      modelCall('search_excursion_tours', DECEMBER),
      modelText(ONE_QUESTION),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText(
        'В программе Стамбул, Троя, Памуккале и Анталия.\nПрограмму файлом пришлёт менеджер.\nКакая дата вам удобна?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    const [list, program] = told.replies;
    for (const part of list!.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
      expect(part).not.toMatch(/\*[А-ЯЁA-Z]|[А-ЯЁ]\*|(?:^|\s)_\p{L}|\p{L}_(?:\s|$)/mu);
    }
    expect(list!.parts!.join('\n')).toContain(
      '💵Сумма обязательной доплаты 300$ в туре (за ужины и входные билеты в музеи)',
    );
    expect(list!.files).toHaveLength(2);
    expect(programTold(told.sent, 'not_in_instagram')).toBeGreaterThanOrEqual(1);
    expect(program!.files).toBeUndefined();
  });
});
