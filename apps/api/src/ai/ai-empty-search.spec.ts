import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_LOOK_MS, type EmptyLook, type NearestDate } from '../search/empty-look.js';
import type { SearchOptions } from '../search/search.service.js';
import type { CalendarRoute } from '../destinations/destination-calendar.js';
import { AI_RULES } from './ai-context.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import { NO_FITTING } from './child-bed-asks.js';

/*
 * An empty search from the customer's city (stage 10, part 9: the owner's case of 2026-11-18):
 * search_tours tells the model why, the nearest dates with seats and the other city that has tours.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
/** The settings of a test: these values, the rest their defaults. */
const settingsOf = (values: Partial<Record<SettingKey, unknown>> = {}) =>
  ({
    get: (key: SettingKey) =>
      Promise.resolve(Object.hasOwn(values, key) ? values[key] : settingDefinition(key).default),
  }) as never;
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

/**
 * The tools over a search that finds `bishkek` from Bishkek and `almaty` from Almaty; `more` (stage
 * 10, part 94) — the settings of the test, the cities the direction is sold from, what other cities
 * find, the other lengths near the dates.
 */
function toolsWith(
  bishkek: SearchResults,
  almaty: SearchResults | undefined,
  look: EmptyLook | 'throws' | undefined,
  slowAlmaty?: Promise<SearchResults>,
  more: {
    settings?: Partial<Record<SettingKey, unknown>>;
    departures?: string[];
    from?: Readonly<Record<string, SearchResults>>;
    near?: NearestDate[];
    /** What Bishkek finds without the budget of the request (stage 10, part 94). */
    bishkekWithoutBudget?: SearchResults;
    /** The routes of the night's calendar (stage 10, part 95); none — no calendar. */
    routes?: CalendarRoute[];
  } = {},
) {
  const searched: SearchQuery[] = [];
  const options: (SearchOptions | undefined)[] = [];
  const looked: {
    query: SearchQuery;
    suppliers: readonly SearchSupplierStatus[];
    place?: { direction?: string | null; destination?: string | null };
  }[] = [];
  const tools = new AiTools(
    {
      search: (query, asked) => {
        searched.push(query);
        options.push(asked);
        const other = more.from?.[query.departure];
        if (other !== undefined) return Promise.resolve(other);
        if (
          query.departure === 'Бишкек' &&
          query.budget === undefined &&
          more.bishkekWithoutBudget
        ) {
          return Promise.resolve(more.bishkekWithoutBudget);
        }
        return query.departure === 'Бишкек'
          ? Promise.resolve(bishkek)
          : (slowAlmaty ?? Promise.resolve(almaty ?? bishkek));
      },
      departuresTo: () => Promise.resolve(more.departures ?? ['Бишкек', 'Алматы']),
      ...(more.near === undefined
        ? {}
        : { nearDates: () => Promise.resolve({ rows: more.near!, requests: 1 }) }),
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
    settingsOf(more.settings),
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    // The night's calendar (stage 10, part 95); none — nothing known of it.
    more.routes === undefined
      ? undefined
      : { forWindow: () => Promise.resolve([]), routesFrom: () => Promise.resolve(more.routes!) },
  );
  return { tools, searched, looked, options };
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
/** Hainan, the customer flies only from his city (stage 10, part 94). */
const ONLY_HOME = JSON.stringify({ ...JSON.parse(HAINAN), departure_only: true });

describe('an empty search from the customer’s city (stage 10, part 9)', () => {
  it('tells why, the nearest dates with seats and the other city that has tours — the customer flies only from his city (stage 10, part 94)', async () => {
    const { tools, searched, looked } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', ONLY_HOME, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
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
    // Stage 10, part 94 (review): he flies only from his city — no other city is named or searched.
    expect(result.output).not.toHaveProperty('other_departure_found');
    expect(result.output).not.toHaveProperty('other_departures');
    // Stage 10, part 102: the nearest day searched as well, nothing there in this test.
    expect(searched.map((query) => query.departure)).toEqual([
      'Бишкек',
      'Бишкек',
      'Бишкек',
      'Бишкек',
    ]);
    expect(searched[2]!.checkIn).toEqual({ from: '2027-01-06', to: '2027-01-06' });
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

      const pending = tools.call('search_tours', ONLY_HOME, CONTEXT);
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
    // Stage 10, part 94: the city named by the model only when the customer flies from his only.
    expect(AI_RULES).toContain(
      'Иначе при nothing_found другой город называешь сам — вторым предложением, после nearest_dates',
    );
  });

  it('tells the model of the list from the city of the setting and of departure_only (stage 10, part 94)', () => {
    const { tools } = toolsWith(resultsOf([]), undefined, LOOK);
    const definition = tools.definitions.find((one) => one.name === 'search_tours')!;

    expect(definition.description).toContain(
      'no_flight_seats, nearest_dates и flight_dates при нём — о городе клиента; dates и cheapest_dates — о departure_used',
    );
    expect(definition.description).toContain(
      'следующий поиск — снова из города клиента, если он сам не попросил другой город',
    );
    expect(definition.description).toContain(
      'departure_only: true — клиент летит только из своего города (правила)',
    );
    expect(definition.description).toContain(
      'other_departure_found — город из other_departures с турами на эти даты и цена от (список оттуда не показан)',
    );
    expect(AI_RULES).toContain(
      'из его города на эти даты ничего нет, а из другого есть — код сам показывает список оттуда (departure_changed): скажи по departure_note, разрешения не спрашивай',
    );
    expect(AI_RULES).toContain(
      'Клиент сказал, что летит только из своего города («только из своего города», «из Алматы не хочу»; просто названный город вылета — не это) — departure_only: true в этом и следующих поисках, пока сам не попросит другой город; другой город ему не называй.',
    );
    // «правила» of the description lead to the rule of departure_only.
    expect(AI_RULES).toContain('departure_only: true');
    const properties = (definition.parameters as { properties: Record<string, unknown> })
      .properties;
    expect(JSON.stringify(properties['departure_only'])).toContain('«из Алматы не хочу»');
    expect(JSON.stringify(properties['departure_only'])).toContain('«вылет из Бишкека»');
  });
});

describe('nothing from the customer’s city on his dates: the list from the city of the setting (stage 10, part 94)', () => {
  it('shows the list from Almaty at once — one search from there, the full flight and the nearest dates of Bishkek kept', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      found: 1,
      departure_used: 'Алматы',
      departure_changed: true,
      no_flight_seats: ['2026-12-30'],
    });
    expect(result.output['nearest_dates']).toEqual([
      {
        check_in: '2027-01-06',
        nights: 7,
        price_from: formatMoney(1_187, 'USD'),
        other_period: true,
      },
    ]);
    expect(result.output['departure_note']).toBe(
      'Из Бишкека на эти даты мест на рейсе уже нет. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Одной строкой после неё назови ближайшие вылеты из Бишкека (nearest_dates, flight_dates): даты и цену от, чтобы клиент мог выбрать. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.output).not.toHaveProperty('other_departure_found');
    expect(result.output).not.toHaveProperty('other_departures');
    expect(result.output).toHaveProperty('offers');
    // One search from Almaty, as the model would make it: the stars of the request.
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек', 'Алматы']);
    expect(searched[2]).toMatchObject({ departure: 'Алматы', stars: [4, 5] });
  });

  it('says there are no departures when no flight is full, and nothing of the nearest dates when none', async () => {
    const { tools } = toolsWith(resultsOf([]), resultsOf([OFFER]), { noSeats: [], nearest: [] });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['departure_note']).toBe(
      'Из Бишкека на эти даты вылетов нет. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(result.output).not.toHaveProperty('no_flight_seats');
  });

  it('waits for the search from Almaty beyond the limit of the look', async () => {
    vi.useFakeTimers();
    try {
      const late = new Promise<SearchResults>((resolve) => {
        setTimeout(() => resolve(resultsOf([OFFER])), EMPTY_LOOK_MS + 5_000);
      });
      const { tools } = toolsWith(resultsOf([]), undefined, LOOK, late);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(EMPTY_LOOK_MS + 5_001);
      const result = await pending;

      expect(result.output).toMatchObject({ status: 'found', departure_used: 'Алматы' });
      expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the answer of before when Almaty has nothing either', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
    expect(result.output['nearest_dates']).toHaveLength(1);
    expect(result.output['other_departures']).toEqual(['Алматы']);
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output).not.toHaveProperty('other_departure_found');
    // From Almaty as from Bishkek: the stars of the request, then any.
    expect(searched.map((query) => [query.departure, query.stars])).toEqual([
      ['Бишкек', [4, 5]],
      ['Бишкек', []],
      ['Алматы', [4, 5]],
      ['Алматы', []],
      // Stage 10, part 102: the nearest day of Bishkek searched as well, nothing there.
      ['Бишкек', [4, 5]],
      ['Бишкек', []],
    ]);
  });

  it('does not switch a search from a city of the setting: the next city is named as before', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([]), LOOK, undefined, {
      settings: { 'search.fallbackDepartures': { cities: 'Алматы, Ташкент' } },
      departures: ['Бишкек', 'Алматы', 'Ташкент'],
      from: { Ташкент: resultsOf([OFFER]) },
    });
    const input = JSON.stringify({ ...JSON.parse(HAINAN), departure: 'Алматы' });

    const result = await tools.call('search_tours', input, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output['other_departures']).toEqual(['Ташкент']);
    expect(result.output['other_departure_found']).toEqual({
      city: 'Ташкент',
      price_from: formatMoney(1_266, 'USD'),
    });
    // Stage 10, part 102: the nearest day of Almaty searched as well, nothing there.
    expect(searched.map((query) => query.departure)).toEqual([
      'Алматы',
      'Алматы',
      'Ташкент',
      'Алматы',
      'Алматы',
    ]);
  });

  it('does not switch when the customer’s city has the dates in other lengths', async () => {
    const { tools } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
      near: [{ checkIn: '2026-12-30', nights: 6, price: 1_100, currency: 'USD', priceKgs: null }],
    });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['other_lengths']).toHaveLength(1);
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output['other_departure_found']).toEqual({
      city: 'Алматы',
      price_from: formatMoney(1_266, 'USD'),
    });
  });

  it('names Almaty as before when its answer is no list to show', async () => {
    const roomOnly = { ...resultsOf([OFFER]), onlyRoomOnly: true } as SearchResults;
    const { tools } = toolsWith(resultsOf([]), roomOnly, LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output['other_departure_found']).toEqual({
      city: 'Алматы',
      price_from: formatMoney(1_266, 'USD'),
    });
  });

  it('searches Almaty with the budget of the customer when his city has nothing: no «over the budget» of a city never searched (review of part 94)', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);
    const input = JSON.stringify({
      ...JSON.parse(HAINAN),
      budget_max: 1_500,
      budget_currency: 'USD',
    });

    const result = await tools.call('search_tours', input, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.output).not.toHaveProperty('relaxed');
    expect(result.output).not.toHaveProperty('budget_none_fit');
    expect(result.output).not.toHaveProperty('relaxed_message');
    const fromAlmaty = searched.filter((query) => query.departure === 'Алматы');
    expect(fromAlmaty.length).toBeGreaterThan(0);
    for (const query of fromAlmaty) {
      expect(query.budget).toEqual({ max: 1_500, currency: 'USD' });
    }
    // The search without the conditions stayed in Bishkek, and the context is left clean.
    expect(
      new Set(searched.filter((query) => query.budget === undefined).map((q) => q.departure)),
    ).toEqual(new Set(['Бишкек']));
  });

  it('keeps the old answer when Bishkek has tours without the budget: relaxed, its list, Almaty not asked (review of part 94)', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
      bishkekWithoutBudget: resultsOf([OFFER]),
    });
    const input = JSON.stringify({
      ...JSON.parse(HAINAN),
      budget_max: 1_500,
      budget_currency: 'USD',
    });

    const result = await tools.call('search_tours', input, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      relaxed: ['budget'],
      budget_none_fit: true,
    });
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(searched.map((query) => query.departure)).not.toContain('Алматы');
  });

  it('tells nothing of a change when both cities are empty with a budget (review of part 94)', async () => {
    const { tools } = toolsWith(resultsOf([]), resultsOf([]), LOOK);
    const input = JSON.stringify({
      ...JSON.parse(HAINAN),
      budget_max: 1_500,
      budget_currency: 'USD',
    });

    const result = await tools.call('search_tours', input, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output).not.toHaveProperty('relaxed');
    expect(result.output).not.toHaveProperty('budget_none_fit');
    expect(result.output['nearest_dates']).toHaveLength(1);
  });

  it('says the conditions, not the flights, are the reason when the customer named a meal (review of part 94)', async () => {
    const { tools } = toolsWith(resultsOf([]), resultsOf([OFFER]), { noSeats: [], nearest: [] });
    const cases = [{ meals: ['AI'] }, { resorts: ['Санья'] }, { stars: [5] }];
    for (const asked of cases) {
      const input = JSON.stringify({ ...JSON.parse(HAINAN), ...asked });

      const result = await tools.call('search_tours', input, CONTEXT);

      expect(String(result.output['departure_note'])).toMatch(
        /^Из Бишкека на эти даты туров с этими условиями нет\. Варианты найдены с вылетом из Алматы\./,
      );
    }
  });

  it('keeps the answer of Bishkek when Almaty is slower than the deadline of the search (review of part 94)', async () => {
    vi.useFakeTimers();
    try {
      const deadlineMs = Number(settingDefinition('search.deadlineSeconds').default) * 1_000;
      const late = new Promise<SearchResults>((resolve) => {
        setTimeout(() => resolve(resultsOf([OFFER])), deadlineMs + 1_000);
      });
      const { tools } = toolsWith(resultsOf([]), undefined, LOOK, late);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(deadlineMs + 1);
      const result = await pending;

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output).not.toHaveProperty('departure_changed');
      await vi.advanceTimersByTimeAsync(2_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not switch on a partial answer or in a quiet search (review of part 94)', async () => {
    const partial = toolsWith(resultsOf([], true), resultsOf([OFFER]), LOOK);
    const first = await partial.tools.call('search_tours', HAINAN, CONTEXT);
    expect(first.output).not.toHaveProperty('departure_changed');
    expect(partial.searched.map((query) => query.departure)).not.toContain('Алматы');
  });

  it('keeps the airline and the charter asked in the search from Almaty', async () => {
    const cases = [
      [{ airline: 'Air Astana' }, { airline: 'Air Astana' }],
      [{ charter_only: true }, { charterOnly: true }],
    ] as const;
    for (const [asked, option] of cases) {
      const { tools, searched, options, looked } = toolsWith(
        resultsOf([]),
        resultsOf([OFFER]),
        LOOK,
      );
      const input = JSON.stringify({ ...JSON.parse(HAINAN), ...asked });

      const result = await tools.call('search_tours', input, CONTEXT);

      expect(result.output).toMatchObject({
        status: 'found',
        departure_used: 'Алматы',
        departure_changed: true,
      });
      expect(String(result.output['departure_note'])).toContain(
        'Из Бишкека на эти даты нет вылетов с этим перелётом. Варианты найдены с вылетом из Алматы.',
      );
      const at = searched.findIndex((query) => query.departure === 'Алматы');
      expect(options[at]).toMatchObject(option);
      // The flight asked has its own near dates: no look of any tour.
      expect(looked).toEqual([]);
    }
  });
});

/** A route of the night's calendar to China read `daysAgo` days ago (stage 10, part 95). */
const calendarRoute = (
  departure: string,
  dates: string[],
  daysAgo = 0,
  country = 'Китай',
): CalendarRoute => ({
  departure,
  country,
  dates,
  checkedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60_000),
});
/** Nothing departs from Bishkek to China, Almaty has departures (stage 10, part 95). */
const NONE_FROM_BISHKEK = [
  calendarRoute('Бишкек', []),
  calendarRoute('Алматы', ['2099-01-10']),
  // The city has a day ahead to another country: its read of the night is not an empty one.
  calendarRoute('Бишкек', ['2099-01-05'], 0, 'Египет'),
];

describe('nothing departs from the customer’s city by the calendar: the city of the setting at once (stage 10, part 95)', () => {
  it('searches Almaty at once — no empty search of Bishkek, the reason of the calendar told', async () => {
    const { tools, searched, looked } = toolsWith(
      resultsOf([]),
      resultsOf([OFFER]),
      LOOK,
      undefined,
      { routes: NONE_FROM_BISHKEK },
    );

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      found: 1,
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.output['departure_note']).toBe(
      'Из Бишкека в это направление вылетов сейчас нет. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.output).not.toHaveProperty('other_departures');
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(result.output).toHaveProperty('offers');
    // One search, from Almaty, as the model would make it; nothing looked into at Bishkek.
    expect(searched.map((query) => [query.departure, query.stars])).toEqual([['Алматы', [4, 5]]]);
    expect(looked).toEqual([]);
  });

  it('searches Bishkek first as before when the calendar is old, misses a route of Bishkek, Bishkek has a day ahead, or there is no calendar', async () => {
    for (const routes of [
      [calendarRoute('Бишкек', [], 4), calendarRoute('Алматы', ['2099-01-10'])],
      [{ ...calendarRoute('Бишкек', []), dates: null, checkedAt: null }, ...NONE_FROM_BISHKEK],
      [calendarRoute('Бишкек', ['2099-01-03']), calendarRoute('Алматы', ['2099-01-10'])],
      [],
    ]) {
      const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
        routes,
      });

      const result = await tools.call('search_tours', HAINAN, CONTEXT);

      expect(searched[0]!.departure).toBe('Бишкек');
      // The list of part 94: Almaty after the empty Bishkek.
      expect(result.output['departure_used']).toBe('Алматы');
    }
  });

  it('keeps to Bishkek when the customer flies only from it', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
      routes: NONE_FROM_BISHKEK,
    });

    const result = await tools.call('search_tours', ONLY_HOME, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(searched.every((query) => query.departure === 'Бишкек')).toBe(true);
  });

  it('searches as before when Almaty has nothing on the dates — and names the days of Almaty the calendar knows after them', async () => {
    const { tools, searched } = toolsWith(
      resultsOf([]),
      resultsOf([]),
      { noSeats: [], nearest: [] },
      undefined,
      {
        routes: [
          calendarRoute('Бишкек', []),
          calendarRoute('Бишкек', ['2099-01-05'], 0, 'Египет'),
          calendarRoute('Алматы', ['2026-12-31', '2099-01-17', '2099-01-03', '2099-01-10']),
          calendarRoute('Алматы', ['2099-01-24']),
        ],
      },
    );

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(searched.map((query) => query.departure).slice(0, 3)).toEqual([
      'Алматы',
      'Алматы',
      'Бишкек',
    ]);
    expect(result.output['later_departures']).toEqual({
      city: 'Алматы',
      dates: ['2099-01-03', '2099-01-10', '2099-01-17'],
    });
  });

  it('names the days of Bishkek after the dates when nothing is near them, none when the nearest dates are told', async () => {
    const routes = [
      calendarRoute('Бишкек', ['2099-02-02', '2099-02-01']),
      calendarRoute('Алматы', ['2099-01-10']),
    ];
    const empty = toolsWith(resultsOf([]), resultsOf([]), { noSeats: [], nearest: [] }, undefined, {
      routes,
    });
    const near = toolsWith(resultsOf([]), resultsOf([]), LOOK, undefined, { routes });

    const nothing = await empty.tools.call('search_tours', HAINAN, CONTEXT);
    const nearest = await near.tools.call('search_tours', HAINAN, CONTEXT);

    expect(nothing.output['later_departures']).toEqual({
      city: 'Бишкек',
      dates: ['2099-02-01', '2099-02-02'],
    });
    expect(nearest.output['nearest_dates']).toHaveLength(1);
    expect(nearest.output).not.toHaveProperty('later_departures');
  });

  it('tells the model of later_departures in the description', () => {
    const { tools } = toolsWith(resultsOf([]), undefined, LOOK);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain(
      'later_departures — ближайшие дни вылета после дат клиента по расписанию туроператоров (city — откуда; это дни вылета, не туры: цены и ночей нет — тур на них не обещай): ничего ближе нет — назови их сам одной строкой; клиент выберет день — поиск на него.',
    );
    // Named, not asked about; an empty search hands nothing to a manager before them.
    expect(AI_RULES).toContain(
      'и сам назови, что есть: nearest_dates, other_departure_found, later_departures — даты и цену от, если она есть; разрешения посмотреть их не спрашивай',
    );
    expect(AI_RULES).toContain(
      'раньше этого пустой поиск — не «не смог помочь» и не причина передавать диалог',
    );
    expect(AI_RULES).not.toContain('и спроси, что смотреть');
    // One step, the likeliest — no choice of two in one question (point 5).
    expect(AI_RULES).toContain(
      'и одним вопросом предложи один, самый вероятный шаг (ближайший месяц, другие ночи или направление) или передай менеджеру (handoff_to_human)',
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
