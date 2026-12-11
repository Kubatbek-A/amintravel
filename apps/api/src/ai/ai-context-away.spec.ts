import { describe, expect, it } from 'vitest';
import type { CalendarRoute } from '../destinations/destination-calendar.js';
import {
  type AiContext,
  assembleContext,
  awayLine,
  awayOf,
  type ContextSource,
} from './ai-context.js';
import { stopList } from '../destinations/stopped-destinations.js';
import type { ActivePrompts } from './prompts-store.js';

/*
 * The line of the calendar in the turn's message (stage 10, part 95: the owner's dialogue of
 * 2026-12-11 — «Раннее бронирование в Турцию», no dates yet, Turkey departs from Almaty only): the
 * model tells the customer where the direction departs from before the first search.
 */

const NOW = new Date('2026-12-11T06:00:00Z');
const LINE =
  '- По расписанию туроператоров из Бишкека сейчас нет вылетов в эти направления, а из другого города есть: Турция - из Алматы; ОАЭ - из Алматы. Клиент просит такое направление - одной строкой скажи, откуда туда вылеты, и спрашивай недостающее для подбора; search_tours сам ищет оттуда (клиент сказал, что летит только из своего города, - другой город не называй).';
const PROMPTS: ActivePrompts = new Map([['system.role', { version: 1, content: 'Роль' }]]);
/** The turn's message of a context: the last item. */
const turnOf = (context: AiContext) => {
  const content = context.input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
};
const SOURCE: ContextSource = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'instagram',
  phoneKnown: false,
  language: null,
  consentAt: null,
  aiReplied: false,
  prompts: PROMPTS,
  offers: [],
  now: NOW,
  history: [
    {
      id: 'm1',
      author: 'customer',
      type: 'text',
      text: 'Раннее бронирование в Турцию',
      occurredAt: NOW,
      editedAt: null,
    },
  ],
};

describe('the line of the directions nothing departs to from the customer’s city (stage 10, part 95)', () => {
  it('names them with the city that has departures, ten at most', () => {
    const away = {
      home: 'Бишкек',
      directions: [
        { country: 'Турция', from: 'Алматы' },
        { country: 'ОАЭ', from: 'Алматы' },
      ],
    };
    const many = Array.from({ length: 12 }, (_, index) => ({
      country: `Страна ${index + 1}`,
      from: 'Алматы',
    }));

    expect(awayLine(away)).toEqual([LINE]);
    expect(awayLine({ home: 'Бишкек', directions: [] })).toEqual([]);
    expect(awayLine(null)).toEqual([]);
    expect(awayLine(undefined)).toEqual([]);
    expect(awayLine({ home: 'Бишкек', directions: many })[0]).toContain('Страна 10 - из Алматы. ');
    expect(awayLine({ home: 'Бишкек', directions: many })[0]).not.toContain('Страна 11');
  });

  it('goes into the turn’s message, never into the instructions', () => {
    const away = { home: 'Бишкек', directions: [{ country: 'Турция', from: 'Алматы' }] };
    const context = assembleContext({ ...SOURCE, away });
    const plain = assembleContext(SOURCE);

    expect(turnOf(context)).toContain('Турция - из Алматы.');
    expect(turnOf(plain)).not.toContain('По расписанию туроператоров');
    expect(context.instructions).toBe(plain.instructions);
  });

  it('leaves a direction of the stop-list out of the line, and the line itself when none is left', () => {
    const away = {
      home: 'Бишкек',
      directions: [
        { country: 'Турция', from: 'Алматы' },
        { country: 'ОАЭ', from: 'Алматы' },
      ],
    };
    const stopped = stopList({ countries: 'турция', reason: 'нет мест' });
    const line = turnOf(assembleContext({ ...SOURCE, away, stoppedDestinations: stopped }));

    expect(line).toContain('ОАЭ - из Алматы.');
    expect(line).not.toContain('Турция - из Алматы');
    const none = turnOf(
      assembleContext({
        ...SOURCE,
        away,
        stoppedDestinations: stopList({ countries: 'Турция, ОАЭ', reason: '' }),
      }),
    );
    expect(none).not.toContain('По расписанию туроператоров');
  });

  it('reads the calendar of the city of the customer and of the setting, none when the read fails', async () => {
    const asked: string[][] = [];
    const routes: CalendarRoute[] = [
      { departure: 'Бишкек', country: 'Турция', dates: [], checkedAt: NOW },
      { departure: 'Алматы', country: 'Турция', dates: ['2027-05-20'], checkedAt: NOW },
      { departure: 'Бишкек', country: 'Египет', dates: ['2027-05-21'], checkedAt: NOW },
    ];
    const calendar = {
      routesFrom: (cities: readonly string[]) => {
        asked.push([...cities]);
        return Promise.resolve(routes);
      },
    };

    expect(await awayOf(calendar, 'Бишкек', 'Алматы, Бишкек', NOW)).toEqual({
      home: 'Бишкек',
      directions: [{ country: 'Турция', from: 'Алматы' }],
    });
    expect(asked).toEqual([['Бишкек', 'Алматы']]);
    expect(
      await awayOf({ routesFrom: () => Promise.reject(new Error('db')) }, 'Бишкек', 'Алматы', NOW),
    ).toBeNull();
  });
});
