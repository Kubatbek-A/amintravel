import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { EmptyLook, NearestDate } from '../search/empty-look.js';
import type { AiSearchResults, NearDatesAsk } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';

/*
 * The dates of the customer (stage 10, part 15: the agency's tasks 6 and 7 of 2026-11-19):
 * «05.01–12.01» is a departure and a return; a date named exactly gets a near date cheaper; a
 * window — every date of departure; nothing on the dates — the other lengths of the trip.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
};
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Vinpearl Resort',
  resort: 'Фукуок',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-05',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 3_089,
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
const resultsOf = (offers: OfferSummary[], more: Partial<AiSearchResults> = {}): SearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-19T05:00:00.000Z',
  suppliers: [STATUS],
  total: offers.length,
  offers,
  ...more,
});
const row = (checkIn: string, price: number, nights = 7): NearestDate => ({
  checkIn,
  nights,
  price,
  currency: 'USD',
  priceKgs: null,
});

/** The tools over a search that answers `found`, the near dates `near`, the look `look`. */
function toolsWith(
  found: SearchResults,
  near: NearestDate[] | undefined | 'none',
  look: EmptyLook = { noSeats: [], nearest: [] },
  requests = 2,
  gate = false,
) {
  // `gate`: the near dates answer only when the list has been numbered — asked one after the other
  // the call waits for ever.
  let numbered: () => void = () => undefined;
  const listed = new Promise<void>((resolve) => {
    numbered = resolve;
  });
  const searched: SearchQuery[] = [];
  const asks: { query: SearchQuery; ask: NearDatesAsk }[] = [];
  const looked: SearchQuery[] = [];
  const requestsBefore: number[] = [];
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return Promise.resolve(found);
      },
      departuresTo: () => Promise.resolve(['Бишкек']),
      datePrices: () =>
        Promise.resolve([
          { checkIn: '2027-01-07', price: 2_540, currency: 'USD' },
          { checkIn: '2027-01-12', price: 2_260, currency: 'USD' },
        ]),
      emptyLook: (query, searchedBefore: readonly SearchSupplierStatus[]) => {
        looked.push(query);
        requestsBefore.push(searchedBefore.reduce((sum, one) => sum + one.requests, 0));
        return Promise.resolve(look);
      },
      ...(near === 'none'
        ? {}
        : {
            nearDates: (query: SearchQuery, _searched: unknown, ask: NearDatesAsk) => {
              asks.push({ query, ask });
              const answer = near === undefined ? undefined : { rows: near, requests };
              return gate ? listed.then(() => answer) : Promise.resolve(answer);
            },
          }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered();
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve([]),
    },
    settings,
    { create: unused },
    { active: unused },
  );
  return { tools, searched, asks, looked, requestsBefore };
}

const INPUT = {
  departure: null,
  country: 'Вьетнам',
  resorts: [],
  check_in_from: '2027-01-05',
  check_in_to: '2027-01-05',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Фукуок',
  direction: null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const call = (tools: AiTools, more: Partial<typeof INPUT> | Record<string, unknown> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);

describe('the dates of a trip (the agency’s task 7)', () => {
  it('searches the departure of return_date on its first date, the nights counted by the code', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]), []);

    await call(tools, {
      check_in_to: '2027-01-12',
      nights_from: 6,
      nights_to: 8,
      return_date: '2027-01-12',
    });

    expect(searched[0]).toMatchObject({
      checkIn: { from: '2027-01-05', to: '2027-01-05' },
      nights: { from: 7, to: 7 },
    });
  });

  it('refuses a return_date not 1 to 30 days after the departure', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]), []);

    const result = await call(tools, { return_date: '2027-01-05' });

    expect(result.output).toMatchObject({ error: 'bad_request', field: 'return_date' });
    expect(searched).toHaveLength(0);
  });

  it('reads a window as long as its nights as the dates of a trip, and says so', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]), []);

    const trip = await call(tools, { check_in_to: '2027-01-12' });
    const window = await call(tools, { check_in_to: '2027-01-20' });

    expect(searched.map((query) => query.checkIn)).toEqual([
      { from: '2027-01-05', to: '2027-01-05' },
      { from: '2027-01-05', to: '2027-01-20' },
    ]);
    expect(trip.output['dates_read_as_trip']).toBe(true);
    expect(window.output).not.toHaveProperty('dates_read_as_trip');
  });
});

describe('a near date cheaper (the agency’s task 6)', () => {
  it('tells the near date at least 5 % cheaper of the same nights, the difference by the code', async () => {
    const { tools, asks } = toolsWith(resultsOf([OFFER], { defaultMeal: ['breakfast'] }), [
      row('2027-01-02', 3_200),
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
    ]);

    const result = await call(tools);

    expect(result.output['cheaper_date']).toEqual({
      check_in: '2027-01-07',
      nights: 7,
      price: formatMoney(2_540, 'USD'),
      cheaper_by: formatMoney(549, 'USD'),
    });
    expect(asks).toHaveLength(1);
    expect(asks[0]!.ask).toEqual({
      days: 3,
      nights: { from: 7, to: 7 },
      meals: ['breakfast'],
      direction: null,
      destination: 'Фукуок',
      reserve: 1,
    });
    expect(result.output).not.toHaveProperty('dates');
  });

  it('tells nothing when no near date is cheaper enough, or the near dates are not to be had', async () => {
    for (const near of [[row('2027-01-05', 3_089), row('2027-01-06', 3_000)], undefined]) {
      const { tools } = toolsWith(resultsOf([OFFER]), near);

      const result = await call(tools);

      expect(result.output).not.toHaveProperty('cheaper_date');
      expect(result.output).not.toHaveProperty('dates');
    }
  });

  it('asks no near dates over the New Year', async () => {
    const { tools, asks } = toolsWith(resultsOf([OFFER]), [row('2027-01-07', 1)]);

    await call(tools, {
      check_in_from: '2026-12-25',
      check_in_to: '2026-12-31',
      new_year: true,
    });

    expect(asks).toHaveLength(0);
  });
});

describe('the dates of a window (the agency’s task 7, point 6)', () => {
  it('gives every date of departure of the window by the request by date, whatever its length', async () => {
    const { tools, asks } = toolsWith(resultsOf([{ ...OFFER, checkIn: '2027-01-12' }]), [
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
      row('2027-01-09', 2_400),
      row('2027-01-12', 2_260),
    ]);

    const result = await call(tools, { check_in_to: '2027-01-12', nights_from: 6, nights_to: 8 });

    expect(asks[0]!.ask).toMatchObject({ days: 0, nights: { from: 6, to: 8 }, reserve: 1 });
    expect(result.output['dates']).toEqual([
      `2027-01-05: от ${formatMoney(3_089, 'USD')}`,
      `2027-01-07: от ${formatMoney(2_540, 'USD')}`,
      `2027-01-09: от ${formatMoney(2_400, 'USD')}`,
      `2027-01-12: от ${formatMoney(2_260, 'USD')}`,
    ]);
    // Stage 10, part 32c: whether the list has the date — the current list of these tools is empty.
    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2027-01-12', price: formatMoney(2_260, 'USD'), in_list: false },
      { check_in: '2027-01-09', price: formatMoney(2_400, 'USD'), in_list: false },
      { check_in: '2027-01-07', price: formatMoney(2_540, 'USD'), in_list: false },
    ]);
  });

  it('gives the dates of the offers found, as before, when the request by date is not to be had', async () => {
    const { tools } = toolsWith(resultsOf([OFFER]), undefined);

    const result = await call(tools, { check_in_to: '2027-01-14', nights_from: 6, nights_to: 8 });

    expect(result.output['dates']).toEqual([
      `2027-01-07: от ${formatMoney(2_540, 'USD')}`,
      `2027-01-12: от ${formatMoney(2_260, 'USD')}`,
    ]);
  });
});

describe('the near dates beside the list (the final review)', () => {
  it('asks the near dates at once with the list, not before it', async () => {
    const { tools } = toolsWith(resultsOf([OFFER]), [row('2027-01-05', 3_089)], undefined, 1, true);

    const result = await call(tools);

    expect(result.output['status']).toBe('found');
  }, 2_000);

  it('asks the dates of a window of 7 days or more, an own window shorter keeps the dates of the offers', async () => {
    const wide = toolsWith(resultsOf([OFFER]), [row('2027-01-05', 3_089)]);
    const narrow = toolsWith(resultsOf([OFFER]), [row('2027-01-05', 3_089)]);

    await call(wide.tools, { check_in_to: '2027-01-12', nights_from: 6, nights_to: 8 });
    const result = await call(narrow.tools, {
      check_in_to: '2027-01-10',
      nights_from: 6,
      nights_to: 8,
    });

    expect(wide.asks).toHaveLength(1);
    expect(narrow.asks).toHaveLength(0);
    expect(result.output).not.toHaveProperty('cheapest_dates');
  });

  it('counts to the limit the requests the near dates made, none for a cache', async () => {
    const asked = toolsWith(
      resultsOf([]),
      [row('2027-01-07', 2_540)],
      { noSeats: ['x'], nearest: [] },
      2,
    );
    const cached = toolsWith(
      resultsOf([]),
      [row('2027-01-07', 2_540)],
      { noSeats: ['x'], nearest: [] },
      0,
    );

    await call(asked.tools);
    await call(cached.tools);

    // The search made 1 request: with the near dates' 2 — 3; a cache — 1.
    expect(asked.requestsBefore).toEqual([3]);
    expect(cached.requestsBefore).toEqual([1]);
  });
});

describe('the other lengths of a trip (the agency’s task 7, point 4)', () => {
  it('tells the departures on the customer’s dates of other nights, and the look of part 9 is not asked', async () => {
    const { tools, asks, looked } = toolsWith(resultsOf([]), [
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
    ]);

    // «05.01–10.01»: 5 nights, the tours of the 5th are of 7.
    const result = await call(tools, { return_date: '2027-01-10' });

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['other_lengths']).toEqual([
      {
        check_in: '2027-01-05',
        nights: 7,
        return_date: '2027-01-12',
        price_from: formatMoney(3_089, 'USD'),
      },
      {
        check_in: '2027-01-07',
        nights: 7,
        return_date: '2027-01-14',
        price_from: formatMoney(2_540, 'USD'),
      },
    ]);
    expect(asks[0]!.ask).toEqual({
      days: 3,
      nights: { from: 3, to: 14 },
      direction: null,
      destination: 'Фукуок',
    });
    expect(looked).toHaveLength(0);
  });

  it('looks as part 9 does when nothing departs on the customer’s dates, its requests counted', async () => {
    const { tools, looked } = toolsWith(resultsOf([]), [row('2027-01-07', 2_540)], {
      noSeats: ['2027-01-05'],
      nearest: [],
    });

    const result = await call(tools);

    expect(result.output).not.toHaveProperty('other_lengths');
    expect(result.output['no_flight_seats']).toEqual(['2027-01-05']);
    expect(looked).toHaveLength(1);
  });
});

describe('the words of the model of the dates (stage 10, part 15)', () => {
  it('reads two dates without nights as a trip, a window only as the customer named it, and tells the fields', () => {
    const { tools } = toolsWith(resultsOf([]), 'none');
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;
    expect(description).not.toContain('а не одна дата');
    expect(description).toContain('две даты без ночей («05.01-12.01»');
    expect(description).toContain('неясно — один вопрос («5-го вылет, 12-го обратно - верно?»)');
    for (const field of ['other_lengths', 'cheaper_date', 'dates_read_as_trip']) {
      expect(description).toContain(field);
    }
    expect(AI_RULES).toContain('other_lengths — первой строкой: на эти ночи туров нет');
    expect(AI_RULES).toContain('cheaper_date — одной строкой после совета');
    expect(AI_RULES).toContain('dates_read_as_trip — первой строкой назови, как понял даты');
    expect(description).toContain('на cheaper_by дешевле самого дешёвого тура на дату клиента');
    expect(AI_RULES).toContain('первой строкой скажи, на какую дату он');
  });
});
