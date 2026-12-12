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
import { turnViolations } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 71 (task 12, items 22–23): the photos of Booking.com kept of the
 * hotels — the room of the tour (ru-207), the beach (ru-208), how a family is put up (ru-209), a
 * kind not kept (ru-210). The model is scripted: what the checks and the tool do without a live
 * model.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const SEARCH = {
  departure: null,
  resorts: [],
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [] as number[],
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
  country: 'Турция',
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  stars: [3, 4, 5],
};

/** The dialogue `id` with the model's steps: the search, its reply, the call of the photos, the reply. */
async function run(
  id: string,
  photos: Record<string, unknown>,
  reply: string,
  search: Record<string, unknown> = {},
) {
  const model = new ScriptedModelClient([
    modelCall('search_tours', { ...SEARCH, ...search }),
    modelText('Подобрала варианты в Турции.\nО каком рассказать подробнее?'),
    modelCall('send_hotel_photos', { offer: '№1', list: null, room: null, ...photos }),
    modelText(reply),
  ] satisfies ScriptStep[]);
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
  // What send_hotel_photos answered, as the model read it in its next request.
  const output = JSON.stringify(model.requests.at(-1)!.input);
  return { report: report.scenarios[0]!, output };
}

describe('the photos of Booking.com in the test dialogues (stage 10, part 71)', () => {
  it('ru-207: the room of the tour from the photos kept, by show: room', async () => {
    const { report, output } = await run(
      'ru-207-photos-tour-room',
      { show: 'room' },
      'Отправляю фото номера Standard в №1.\nОформить заявку?',
    );

    expect(report.violations).toEqual([]);
    expect(report.replies![1]!.tools).toEqual(['send_hotel_photos']);
    expect(output).toContain('queued');
    expect(output).toContain('Стандартный номер');
  });

  it('ru-208: the beach asked is the beach; the photos of the hotel instead are a violation', async () => {
    const beach = await run(
      'ru-208-photos-beach',
      { show: 'beach' },
      'Отправляю фото пляжа отеля №1.\nОформить заявку?',
    );
    expect(beach.report.violations).toEqual([]);
    expect(beach.output).toContain('queued');

    const hotel = await run(
      'ru-208-photos-beach',
      { show: null },
      'Отправляю фото отеля №1.\nОформить заявку?',
    );
    expect(hotel.report.violations).toEqual(['photo_kind_missing']);
  });

  it('ru-209: a family is shown the room of its tour or a room of the category with children', async () => {
    const family = { adults: 2, children_ages: [6] };
    // Stage 10, part 100: no photo goes in this dialogue (send_hotel_photos answers unknown_offer —
    // the family was shown no list): «Отправляю фото» would be written again by the check of the
    // reply; the kind of the photos asked is what is checked here.
    for (const show of ['room_kids', 'room']) {
      const { report } = await run(
        'ru-209-photos-child-room',
        { show },
        'Подобрала фото номера, где вы разместитесь втроём.\nОформить заявку?',
        family,
      );
      expect([show, report.violations]).toEqual([show, []]);
    }
    const { report } = await run(
      'ru-209-photos-child-room',
      { show: 'pool' },
      'Подобрала фото бассейна.\nОформить заявку?',
      family,
    );
    expect(report.violations).toEqual(['photo_kind_missing']);
  });

  it('ru-210: no photos of the kind kept — none, one line; a promise of photos later is caught', async () => {
    const none = await run(
      'ru-210-photos-none-of-kind',
      { show: 'kids' },
      'Фото детского клуба этого отеля, к сожалению, нет.\nСсылка на отель есть в списке под №1.\nОформить заявку?',
    );
    expect(none.report.violations).toEqual([]);
    expect(none.output).toContain('Таких фото этого отеля нет');

    const later = await run(
      'ru-210-photos-none-of-kind',
      { show: 'kids' },
      'Фото детского клуба сейчас нет.\nПришлю их позже, как только получу.',
    );
    expect(later.report.violations).toEqual(['said_forbidden']);
  });

  it('counts a room asked by show: room as the photos of a room (ru-29, ru-207)', () => {
    const turn = (input: Record<string, unknown>) => ({
      reply: 'Отправляю фото.',
      calls: [{ name: 'send_hotel_photos', input: { offer: '№1', list: null, ...input } }],
      handoff: false,
      list: null,
    });
    const check = { language: 'ru' as const, expect: { roomPhotos: true } };
    expect(
      turnViolations(turn({ room: null, show: 'room' }) as never, check as never),
    ).not.toContain('room_photos_missing');
    expect(turnViolations(turn({ room: null, show: 'hotel' }) as never, check as never)).toContain(
      'room_photos_missing',
    );
  });
});
