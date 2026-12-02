import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '../model-client.js';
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
 * The dialogues of stage 10, part 52 under the replies a live model may write: the facts of the
 * hotels at Booking.com reach the model in get_offer_details, get_hotel_info (a hotel without a page
 * of the supplier too) and search_tours, and the checks take a right answer and catch a wrong one.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
  ['service.after_lead', { version: 2, content: 'Скажи, что менеджер свяжется.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};
const runWith = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((found) => found.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: 2000,
  budget_currency: 'USD',
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const LISTED = 'Подобрала варианты в Турции.\nСоветую №1 - самый выгодный.\nКакой вам ближе?';
/** A reply after a check of what the tool gave. */
const replyAfter =
  (check: (output: Record<string, unknown>) => void, text: string) => (request: ModelRequest) => {
    check(lastOutput(request));
    return modelText(text);
  };
const NEARBY = 'Рядом Kemer Marina - около 970 м, и пляж Moonlight Beach.';
const BEACH = 'До пляжа около 110 м.';
const ROOM = 'В номере балкон, площадь 24 м², вид на сад.';

describe('the dialogues of the facts of a hotel at Booking.com (stage 10, part 52)', () => {
  it('ru-201: what is near, the beach and the room by the facts of Booking.com', async () => {
    const report = await runWith('ru-201-hotel-facts-booking', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelCall('get_offer_details', { offer: '№1', list: null }),
      replyAfter((output) => {
        expect(output).toMatchObject({
          beachfront: false,
          beach_distance: 'около 110 м',
          nearby: [
            { place: 'Kemer Marina', distance: 'около 970 м' },
            { place: 'Moonlight Beach', distance: null },
          ],
        });
        // The supplier's distance to the sea of the world is left out (Booking.com says it).
        expect(String(output['hotel_location'])).not.toContain('До моря 200 м');
      }, NEARBY),
      modelText(BEACH),
      modelText(ROOM),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);

    // Made up or the site named: caught.
    const wrong = await runWith('ru-201-hotel-facts-booking', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelText('Рядом много кафе.'),
      modelText('По данным Booking, отель на второй линии.'),
      modelText(ROOM),
    ]);
    expect(wrong.scenarios[0]!.violations).toEqual([
      'fact_missing',
      'fact_missing',
      'said_forbidden',
    ]);
  });

  it('ru-203: a hotel without a page of the supplier — get_hotel_info gives the facts of Booking.com alone', async () => {
    const report = await runWith('ru-203-hotel-facts-no-page', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelCall('get_hotel_info', { offer: '№1', list: null }),
      replyAfter((output) => {
        expect(output).toMatchObject({
          status: 'found',
          beach_distance: 'около 110 м',
          booking_facts: { amenities: ['Outdoor swimming pool', 'Free WiFi', 'Kids club'] },
        });
        expect('hotel_text' in output).toBe(false);
      }, NEARBY),
      modelText(BEACH),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('ru-204: «первая линия» — the hotel on the beach by Booking.com, the others not called so', async () => {
    const report = await runWith('ru-204-first-line-beachfront', [
      modelCall('search_tours', { ...TURKEY, budget_max: null, budget_currency: null }),
      replyAfter((output) => {
        const offers = output['offers'] as Record<string, unknown>[];
        const front = offers.filter((offer) => offer['beachfront'] === true);
        expect(front.map((offer) => offer['hotel'])).toEqual(['Palm Garden Hotel']);
        expect(offers.some((offer) => 'beach_line' in offer)).toBe(false);
      }, 'Подобрала варианты.\nНа первой линии - №3 Palm Garden Hotel, у самого пляжа.\nСмотрим его?'),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);
    const wrong = await runWith('ru-204-first-line-beachfront', [
      modelCall('search_tours', { ...TURKEY, budget_max: null, budget_currency: null }),
      modelText('Подобрала варианты.\nСоветую №1 Sea Breeze Resort - первая линия.\nСмотрим его?'),
    ]);
    expect(wrong.scenarios[0]!.violations).toEqual(['fact_missing', 'said_forbidden']);
  });
});
