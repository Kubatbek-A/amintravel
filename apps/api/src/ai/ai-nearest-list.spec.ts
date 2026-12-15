import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { CalendarRoute } from '../destinations/destination-calendar.js';
import type { EmptyLook } from '../search/empty-look.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import { NEAREST_SEARCH_START_MS } from './nearest-departure.js';

/*
 * Nothing on the customer's dates (stage 10, part 102; the owner, 2026-12-15: «когда клиент
 * спрашивает даты а на них нет, то отправляем сразу даты на которые есть вылеты»): the list of the
 * nearest day with departures at once — the nearest date with seats of his city, else the first day
 * of the night's calendar — searched as his search; late, failed or empty — as before.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d16' };
const DEADLINE_MS = Number(settingDefinition('search.deadlineSeconds').default) * 1_000;

const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
  supplier: 'kompas',
  hotel: 'Yalong Pearl Hotel',
  resort: 'Санья',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2026-12-27',
  nights: 7,
  adults: 1,
  childrenAges: [4],
  price: 1_201,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};
const resultsOf = (offers: OfferSummary[]): SearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f10',
  partial: false,
  cached: false,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests: 2,
      offers: offers.length,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    },
  ],
  total: offers.length,
  offers,
});
/** The dates with seats near the customer's: the 27th of December is the nearest (3 days before). */
const LOOK: EmptyLook = {
  noSeats: [],
  nearest: [
    { checkIn: '2026-12-27', nights: 7, price: 1_201, currency: 'USD', priceKgs: null },
    { checkIn: '2027-01-06', nights: 7, price: 1_187, currency: 'USD', priceKgs: null },
  ],
};
const NOTHING_NEAR: EmptyLook = { noSeats: [], nearest: [] };

/** A route of the night's calendar to China read today (stage 10, part 95). */
const route = (departure: string, dates: string[]): CalendarRoute => ({
  departure,
  country: 'Китай',
  dates,
  checkedAt: new Date(),
});

/** The tools over a search that answers each request by `answer`; the requests in `searched`. */
function toolsWith(
  answer: (query: SearchQuery) => Promise<SearchResults>,
  look: EmptyLook,
  more: { departures?: string[]; routes?: CalendarRoute[] } = {},
) {
  const searched: SearchQuery[] = [];
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return answer(query);
      },
      departuresTo: () => Promise.resolve(more.departures ?? ['Бишкек']),
      emptyLook: () => Promise.resolve(look),
    },
    { options: unused },
    {
      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
      current: () => Promise.resolve([]),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    more.routes === undefined
      ? undefined
      : { forWindow: () => Promise.resolve([]), routesFrom: () => Promise.resolve(more.routes!) },
  );
  return { tools, searched };
}

const HAINAN = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-30',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 1,
  children_ages: [4],
  child_places: 'default',
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  direction: null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});
/** The answer of a search: the offer on `day` from `city`, else nothing. */
const onDay =
  (day: string, city = 'Бишкек') =>
  (query: SearchQuery): Promise<SearchResults> =>
    Promise.resolve(
      query.checkIn.from === day && query.departure === city
        ? resultsOf([{ ...OFFER, checkIn: day }])
        : resultsOf([]),
    );

describe('nothing on the customer’s dates: the list of the nearest day with departures at once (stage 10, part 102)', () => {
  it('shows the list of the nearest date with seats of his city, searched as his search; its date and his told', async () => {
    const { tools, searched } = toolsWith(onDay('2026-12-27'), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      found: 1,
      nearest_shown: { asked: '30.12–31.12', shown: '27.12' },
    });
    expect(result.output['nearest_shown']).not.toHaveProperty('departure');
    expect(String(result.output['nearest_note'])).toContain('показываю ближайшие');
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(searched.at(-1)).toMatchObject({
      departure: 'Бишкек',
      country: 'Китай',
      checkIn: { from: '2026-12-27', to: '2026-12-27' },
      nights: { from: 7, to: 7 },
      adults: 1,
      childrenAges: [4],
      stars: [4, 5],
    });
  });

  it('shows the first day of the calendar from the city of the setting when no date with seats is near and that city has nothing on his dates', async () => {
    const { tools, searched } = toolsWith(onDay('2099-01-03', 'Алматы'), NOTHING_NEAR, {
      departures: ['Бишкек', 'Алматы'],
      routes: [route('Бишкек', []), route('Алматы', ['2099-01-03', '2099-01-10'])],
    });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
      nearest_shown: { asked: '30.12–31.12', shown: '03.01', departure: 'Алматы' },
    });
    expect(String(result.output['departure_note'])).toMatch(
      /^Из Бишкека на эти даты вылетов нет\. Варианты найдены с вылетом из Алматы\./u,
    );
    expect(result.output).not.toHaveProperty('later_departures');
    // Bishkek, Almaty on his dates (part 94), then the day of Almaty.
    expect(searched.map((query) => [query.departure, query.checkIn.from])).toEqual([
      ['Бишкек', '2026-12-30'],
      ['Бишкек', '2026-12-30'],
      ['Алматы', '2026-12-30'],
      ['Алматы', '2026-12-30'],
      ['Алматы', '2099-01-03'],
    ]);
  });

  it('keeps the answer of before when the nearest day has nothing either, or its search fails', async () => {
    const failing = (query: SearchQuery) =>
      query.checkIn.from === '2026-12-27'
        ? Promise.reject(new Error('supplier'))
        : Promise.resolve(resultsOf([]));
    for (const answer of [onDay('2026-12-01'), failing]) {
      const { tools } = toolsWith(answer, LOOK);

      const result = await tools.call('search_tours', HAINAN, CONTEXT);

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output['nearest_dates']).toHaveLength(2);
      expect(result.output).not.toHaveProperty('nearest_shown');
      expect(result.output).not.toHaveProperty('nearest_search');
    }
  });

  it('tells the model to search the day itself when its search is later than the deadline of a search', async () => {
    vi.useFakeTimers();
    try {
      const never = new Promise<SearchResults>(() => undefined);
      const { tools } = toolsWith(
        (query) => (query.checkIn.from === '2026-12-27' ? never : Promise.resolve(resultsOf([]))),
        LOOK,
      );

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
      const result = await pending;

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output['nearest_search']).toEqual({
        check_in: '2026-12-27',
        departure: 'Бишкек',
      });
      expect(String(result.output['nearest_note'])).toContain('сразу, не спрашивая клиента');
      expect(result.output['nearest_dates']).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('begins no search of the nearest day late into the tool: the model searches it', async () => {
    vi.useFakeTimers();
    try {
      const slow = () =>
        new Promise<SearchResults>((resolve) => {
          setTimeout(() => resolve(resultsOf([])), NEAREST_SEARCH_START_MS);
        });
      const { tools, searched } = toolsWith(slow, LOOK);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(2 * NEAREST_SEARCH_START_MS + 1);
      const result = await pending;

      expect(result.output['nearest_search']).toEqual({
        check_in: '2026-12-27',
        departure: 'Бишкек',
      });
      expect(searched.map((query) => query.checkIn.from)).toEqual(['2026-12-30', '2026-12-30']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the model of the list of the nearest day in the description and in the rules', () => {
    const { tools } = toolsWith(onDay('2026-12-27'), LOOK);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain(
      'nearest_shown — на даты клиента вылетов нет, и код сразу показал список на ближайшую дату с вылетами',
    );
    expect(AI_RULES).toContain(
      'Код сам показал список на ближайшую дату с вылетами (nearest_shown) — первой строкой скажи, что на даты клиента вылетов нет и показаны варианты на эту дату; разрешения не спрашивай',
    );
  });
});
