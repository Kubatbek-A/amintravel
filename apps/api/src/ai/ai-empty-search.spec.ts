import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_LOOK_MS, type EmptyLook } from '../search/empty-look.js';
import { AI_RULES } from './ai-context.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import { NO_FITTING } from './child-bed-asks.js';

/*
 * An empty search from the customer's city (stage 10, part 9: the owner's case of 2026-11-18):
 * search_tours tells the model why, the nearest dates with seats and the other city that has tours.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const status = (outcome: SearchSupplierStatus['outcome']): SearchSupplierStatus => ({
  supplier: 'kompas',
  name: 'Kompas',
  outcome,
  requests: 2,
  offers: 0,
  narrowed: false,
  error: outcome === 'ok' ? null : 'timeout',
  busy: false,
  skipReason: null,
});
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Yalong Pearl Hotel',
  resort: 'Санья',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2026-12-30',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_266,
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
const resultsOf = (offers: OfferSummary[], partial = false): SearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial,
  cached: false,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [status('ok')],
  total: offers.length,
  offers,
});
const LOOK: EmptyLook = {
  noSeats: ['2026-12-30'],
  nearest: [{ checkIn: '2027-01-06', nights: 7, price: 1_187, currency: 'USD', priceKgs: null }],
};

/** The tools over a search that finds `bishkek` from Bishkek and `almaty` from Almaty. */
function toolsWith(
  bishkek: SearchResults,
  almaty: SearchResults | undefined,
  look: EmptyLook | 'throws' | undefined,
  slowAlmaty?: Promise<SearchResults>,
) {
  const searched: SearchQuery[] = [];
  const looked: {
    query: SearchQuery;
    suppliers: readonly SearchSupplierStatus[];
    place?: { direction?: string | null; destination?: string | null };
  }[] = [];
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return query.departure === 'Бишкек'
          ? Promise.resolve(bishkek)
          : (slowAlmaty ?? Promise.resolve(almaty ?? bishkek));
      },
      departuresTo: () => Promise.resolve(['Бишкек', 'Алматы']),
      ...(look === undefined
        ? {}
        : {
            emptyLook: (
              query: SearchQuery,
              suppliers: readonly SearchSupplierStatus[],
              place?: { direction?: string | null; destination?: string | null },
            ) => {
              looked.push({ query, suppliers, ...(place === undefined ? {} : { place }) });
              return look === 'throws' ? Promise.reject(new Error('db')) : Promise.resolve(look);
            },
          }),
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
  );
  return { tools, searched, looked };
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
  // Stage 10, part 92: the bed of the only child said — no question first.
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

describe('an empty search from the customer’s city (stage 10, part 9)', () => {
  it('tells why, the nearest dates with seats and the other city that has tours', async () => {
    const { tools, searched, looked } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
    expect(result.output['nearest_dates']).toEqual([
      // Out of the dates asked (stage 10, part 93): said to be another period.
      {
        check_in: '2027-01-06',
        nights: 7,
        price_from: formatMoney(1_187, 'USD'),
        other_period: true,
      },
    ]);
    expect(result.output['asked']).toEqual({ dates: '30.12–31.12', nights: '7' });
    expect(result.output['other_departure_found']).toEqual({
      city: 'Алматы',
      price_from: formatMoney(1_266, 'USD'),
    });
    expect(result.output['other_departures']).toEqual(['Алматы']);
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек', 'Алматы']);
    // The stars widened found nothing either: the request looked into has none.
    expect(looked).toHaveLength(1);
    expect(looked[0]!.query).toMatchObject({ departure: 'Бишкек', stars: [] });
    expect(looked[0]!.suppliers).toEqual([status('ok')]);
  });

  it('gives the look the direction and the destination of the search', async () => {
    const { tools, looked } = toolsWith(resultsOf([]), undefined, LOOK);
    const input = JSON.stringify({ ...JSON.parse(HAINAN), direction: 'Санья' });

    await tools.call('search_tours', input, CONTEXT);

    expect(looked[0]!.place).toEqual({ direction: 'Санья', destination: 'Хайнань' });
  });

  it('does not wait for the search from the other city beyond the limit of the look (stage 10, part 9)', async () => {
    vi.useFakeTimers();
    try {
      const never = new Promise<SearchResults>(() => undefined);
      const { tools } = toolsWith(resultsOf([]), undefined, LOOK, never);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(EMPTY_LOOK_MS + 1);
      const result = await pending;

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
      expect(result.output).not.toHaveProperty('other_departure_found');
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells nothing of them when the other city has nothing too, the look tells nothing or fails', async () => {
    const empty = { noSeats: [], nearest: [] };
    for (const look of [empty, 'throws', undefined] as const) {
      const { tools } = toolsWith(resultsOf([]), resultsOf([]), look);

      const result = await tools.call('search_tours', HAINAN, CONTEXT);

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output).not.toHaveProperty('no_flight_seats');
      expect(result.output).not.toHaveProperty('nearest_dates');
      expect(result.output).not.toHaveProperty('other_departure_found');
    }
  });

  it('looks into nothing when the search found tours or the supplier did not answer in full', async () => {
    const found = toolsWith(resultsOf([OFFER]), undefined, LOOK);
    const partial = toolsWith(resultsOf([], true), undefined, LOOK);

    await found.tools.call('search_tours', HAINAN, CONTEXT);
    const result = await partial.tools.call('search_tours', HAINAN, CONTEXT);

    expect(found.looked).toEqual([]);
    expect(partial.looked).toEqual([]);
    expect(found.searched.map((query) => query.departure)).toEqual(['Бишкек']);
    expect(partial.searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек']);
    expect(result.output).not.toHaveProperty('other_departure_found');
  });

  it('tells the model of them in the description and in the rules', () => {
    const { tools } = toolsWith(resultsOf([]), undefined, LOOK);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain(
      'no_flight_seats — даты вылета, на которые туры есть, но мест на рейсе нет (их не показывай и под запрос не предлагай)',
    );
    expect(description).toContain('nearest_dates — ближайшие вылеты с местами из того же города');
    expect(description).toContain('other_departure_found — город из other_departures');
    expect(AI_RULES).toContain(
      'no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»',
    );
    expect(AI_RULES).toContain(
      'только тогда другой город называешь сам — вторым предложением, после nearest_dates',
    );
  });
});

describe('a search no hotel of which holds the party (stage 10, part 92)', () => {
  it('tells no_fitting_rooms with what to offer, sends no list, looks into no other city', async () => {
    const { tools, searched, looked } = toolsWith(
      { ...resultsOf([]), total: 5, noFitting: { hotels: 4 } } as SearchResults,
      resultsOf([OFFER]),
      LOOK,
    );
    const input = JSON.stringify({ ...JSON.parse(HAINAN), adults: 2, children_ages: [3, 6] });

    const result = await tools.call('search_tours', input, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'no_fitting_rooms',
      hotels_looked: 4,
      child_places: 'default',
      message: NO_FITTING,
    });
    expect(result.list).toBeUndefined();
    expect(searched).toHaveLength(1);
    expect(looked).toEqual([]);
  });
});
