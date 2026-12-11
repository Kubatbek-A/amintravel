import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { UNREAD_LINE } from '../ai-context.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { ATTACHMENT_TOLD } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 95 (the owner's dialogues of 2026-12-11): a first message of a
 * post sent on — the greeting and the question, nothing of the file (ig-12); «2» and the number with
 * the card of Instagram — the lead of №2 (ig-13); Turkey from Bishkek, no departure in the calendar
 * — Almaty named before the dates, the list from Almaty at once (ru-226).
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

const TURKEY = {
  departure: null,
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

describe('a file not read, a variant chosen, the calendar of the departures (stage 10, part 95)', () => {
  it('tells a reply that talks of a file not read, never an ordinary one', () => {
    for (const said of [
      'Вложение мне не видно, поэтому напишите, пожалуйста, что в нём.',
      'Можете прислать скриншот или название тура?',
      'Какое объявление вас заинтересовало?',
      'Видео мне не видно.',
      'К сожалению, не удалось прочитать голосовое.',
      'Я не вижу ваше видео.',
      'Пришлите, пожалуйста, скрин.',
    ]) {
      expect([said, ATTACHMENT_TOLD.test(said)]).toEqual([said, true]);
    }
    for (const said of [
      'Здравствуйте! ☀️\nЧем могу помочь с подбором тура?',
      'Из номера видно море.',
      'Фото отеля отправлю после подборки.',
      'На скриншоте тур другой турфирмы: 1 150 USD - это не наша цена.',
    ]) {
      expect([said, ATTACHMENT_TOLD.test(said)]).toEqual([said, false]);
    }
  });

  it('ig-12: a post sent on first — the line of the turn sent; the greeting with the question passes, talk of the file is caught', async () => {
    const good = await run('ig-12-attachment-first', [
      modelText(
        'Здравствуйте! ☀️\n\nНа связи ассистент Амин Трэвел, буду рада помочь вам с подбором тура.\n\nКуда и когда планируете поездку?',
      ),
    ]);
    const bad = await run('ig-12-attachment-first', [
      modelText(
        'Здравствуйте! ☀️\n\nКакое объявление вас заинтересовало?\n\nМожете прислать скриншот?',
      ),
    ]);

    expect(good.sent).toContain(UNREAD_LINE);
    expect(good.sent).toContain('[вложение]');
    expect(good.violations).toEqual([]);
    expect(bad.violations).toContain('attachment_told');
  });

  it('ig-13: «2», then the number with the card of Instagram — the number alone in the history, the lead of №2 with it', async () => {
    const result = await run('ig-13-choice-lead', [
      modelCall('search_tours', TURKEY),
      modelText('Подобрала варианты.\n\nКакой вам ближе?'),
      modelText(
        'Отличный выбор: №2.\n\nНапишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит бронь.',
      ),
      modelCall('create_lead', {
        offer: '№2',
        list: null,
        customer_name: 'Асан Усонов',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: '+996 700 621 009',
      }),
      modelText('Заявка оформлена 🙌\n\nМенеджер свяжется с вами в течение 15 минут.'),
    ]);

    expect(result.statuses).toEqual([['found'], [], ['create_lead']]);
    expect(result.sent).toContain('Асан Усонов 0700621009');
    expect(result.sent).not.toContain('[вложение] Асан');
    expect(result.violations).toEqual([]);
  });

  it('ru-226: Almaty named before the dates by the line of the turn; the search goes from Almaty at once, its list sent', async () => {
    const result = await run('ru-226-calendar-almaty', [
      modelText(
        'Здравствуйте! ☀️\nВ Турцию сейчас вылеты из Алматы.\nНа какие даты и сколько вас будет?',
      ),
      modelCall('search_tours', TURKEY),
      modelText(
        'Из Бишкека в Турцию сейчас вылетов нет - подобрала варианты с вылетом из Алматы.\nКакой вам ближе?',
      ),
    ]);

    expect(result.sent).toContain(
      'По расписанию туроператоров из Бишкека сейчас нет вылетов в эти направления',
    );
    expect(result.sent).toContain('Турция - из Алматы');
    expect(result.statuses).toEqual([[], ['found']]);
    expect(result.lists[1]).toContain('из Алматы');
    expect(result.sent).toMatch(/departure_note\\+":\\+"Из Бишкека в это направление вылетов/u);
    expect(result.violations).toEqual([]);
  });
});
