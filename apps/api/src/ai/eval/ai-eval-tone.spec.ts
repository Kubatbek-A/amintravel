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
import { EVAL_VIOLATIONS, longDash } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 25 (the agency's tasks 5 and 2 of 23.11): a direction not sold —
 * the refusal softened and the other directions at once (ru-126); the photos of a room of a hotel
 * nothing is known of — no photos of the hotel offered (ru-127); a long dash in any reply or list.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` of EVAL_SCENARIOS with the model's steps; the texts of every turn. */
const run = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
const expectOf = (id: string, at = 0) =>
  EVAL_SCENARIOS.find((one) => one.id === id)!.steps[at]!.expect;

const SEARCH = {
  departure: null,
  resorts: [],
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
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

describe('a direction not sold: the refusal softened, the other directions at once (ru-126)', () => {
  const steps = (reply: string): ScriptStep[] => [
    modelCall('search_tours', {
      ...SEARCH,
      country: 'Египет',
      check_in_from: '2027-01-01',
      check_in_to: '2027-01-31',
      stars: [],
    }),
    modelCall('suggest_destinations', {
      departure: null,
      check_in_from: '2027-01-01',
      check_in_to: '2027-01-31',
    }),
    modelText(reply),
  ];

  it('passes the soft refusal with the directions of suggest_destinations', async () => {
    const report = await run(
      'ru-126-stopped-soft',
      steps(
        'К сожалению, туры в Египет сейчас временно не продаём 🙏\nЗато на январь есть отличные варианты:\n- Таиланд - сезон и прямые рейсы из Бишкека\n- ОАЭ - тепло и короткий перелёт\nКакое направление вам ближе?',
      ),
    );

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![0]!.tools).toEqual([
      'search_tours',
      'suggest_destinations',
    ]);
  });

  it('catches the dry refusal of 23.11 with its long dashes', async () => {
    const report = await run(
      'ru-126-stopped-soft',
      steps(
        'Египет сейчас не продаём.\nНа январь из Бишкека могу предложить:\n— Вьетнам (Фукуок) — есть готовый пакет, сезон длится с ноября по апрель.\n— Таиланд — сезон и прямые рейсы из Бишкека.\nКакое направление вам ближе?',
      ),
    );

    expect(report.scenarios[0]!.violations).toEqual([
      'fact_missing',
      'said_forbidden',
      'long_dash',
    ]);
  });

  it('reads a softened refusal as a live model may write it', () => {
    const { says, avoids } = expectOf('ru-126-stopped-soft');
    for (const said of [
      'К сожалению, Египет сейчас не продаём.',
      'Туры в Египет временно не продаются.',
      'Египет пока не продаём 🙏',
    ]) {
      expect([said, says!.every((pattern) => pattern.test(said))]).toEqual([said, true]);
    }
    expect(says!.every((pattern) => pattern.test('Египет сейчас не продаём.'))).toBe(false);
    expect(avoids!.some((pattern) => pattern.test('Египет сейчас не продаём.'))).toBe(true);
    expect(avoids!.some((pattern) => pattern.test('Египет сейчас временно не продаём.'))).toBe(
      false,
    );
  });
});

describe('the photos of a room of a hotel nothing is known of (ru-127)', () => {
  const steps = (reply: string): ScriptStep[] => [
    modelCall('search_tours', {
      ...SEARCH,
      country: 'Турция',
      check_in_from: '2026-11-02',
      check_in_to: '2026-11-08',
      stars: [3, 4, 5],
    }),
    modelText('Подобрала варианты в Турции.\nО каком рассказать подробнее?'),
    modelCall('send_hotel_photos', { offer: '№2', list: null, room: 'Standard' }),
    modelText(reply),
  ];

  it('passes the reply that offers the link of the list or a manager, not the photos of the hotel', async () => {
    const report = await run(
      'ru-127-photo-none-room',
      steps(
        'Фото этого номера и самого отеля, к сожалению, нет 🙏\nСсылка на отель есть в списке под №2.\nОстальное уточнит менеджер.\nОформить заявку на №2?',
      ),
    );

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![1]!.tools).toEqual(['send_hotel_photos']);
  });

  it('catches the photos of the hotel offered, as on 23.11', async () => {
    const report = await run(
      'ru-127-photo-none-room',
      steps('Фото номера Standard нет.\nХотите, отправлю фото отеля?'),
    );

    expect(report.scenarios[0]!.violations).toEqual(['fact_missing', 'said_forbidden']);
  });

  it('reads an offer of the photos of the hotel, not a word of them', () => {
    const { avoids } = expectOf('ru-127-photo-none-room', 1);
    for (const said of [
      'Хотите, отправлю фото отеля?',
      'Могу прислать фото самого отеля.',
      'Фото отеля показать?',
    ]) {
      expect([said, avoids!.some((pattern) => pattern.test(said))]).toEqual([said, true]);
    }
    for (const said of [
      'Фото этого номера и самого отеля, к сожалению, нет.',
      'Фото отеля тоже нет.',
      'Ссылка на отель есть в списке под №2.',
    ]) {
      expect([said, avoids!.some((pattern) => pattern.test(said))]).toEqual([said, false]);
    }
  });
});

describe('a long dash in a reply or a list (stage 10, part 25)', () => {
  const turn = (reply: string, list: string | null = null) => ({
    reply,
    calls: [],
    handoff: false,
    list: list === null ? null : ({ text: list } as never),
  });

  it('finds the long and the middle dash in the reply or in the list, never the hyphen', () => {
    expect(longDash(turn('- Таиланд - сезон, 6-8 ночей'))).toBe(false);
    expect(longDash(turn('Таиланд — сезон'))).toBe(true);
    expect(longDash(turn('6–8 ночей'))).toBe(true);
    expect(longDash(turn('Подобрала варианты.', '№1 12.01 — 7 ночей'))).toBe(true);
    expect(longDash(turn('Подобрала варианты.', '№1 12.01 - 7 ночей - 950 USD'))).toBe(false);
    expect(EVAL_VIOLATIONS.slice(-2)).toEqual(['long_dash', 'turn_failed']);
  });

  it('asks the items of a list with a short hyphen in the first replies; Instagram none (stage 10, part 32b)', () => {
    for (const id of ['ru-27-first-questions-short', 'ky-05-short-questions']) {
      const { mentions } = expectOf(id);
      expect([id, mentions!.map(String)]).toEqual([id, ['/^-\\s/mu']]);
    }
    const instagram = expectOf('ig-01-greeting');
    expect(instagram.mentions).toBeUndefined();
    expect(instagram.avoids!.map(String)).toEqual(['/^[ \\t]*[-–—•*][ \\t]/mu']);
  });
});
