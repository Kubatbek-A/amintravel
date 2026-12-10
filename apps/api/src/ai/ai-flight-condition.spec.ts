import {
  type OfferSummary,
  type SearchQuery,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { NearestDate } from '../search/empty-look.js';
import type { AiSearchResults, NearDatesAsk, SearchOptions } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';

/*
 * The flight the customer asks for (stage 10, part 34b — the dialogues of 26.11: «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет»; «С вылетом эйр астана есть
 * варианты?» was answered by the two of five shown): the condition goes to the search, the model is
 * told the charters of the whole search, and the near dates of the flight when nothing of it is found.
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
/** The next year: the dates of the tests never pass. */
const Y = new Date().getFullYear() + 1;
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Novotel Phuket Kamala Beach',
  resort: 'Камала',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: `${Y}-01-07`,
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 2_754,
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
const FOUND: AiSearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-26T05:00:00.000Z',
  suppliers: [STATUS],
  total: 1,
  offers: [OFFER],
};

/** The tools over a search that answers `found`; what it was asked, the near dates and the looks. */
function toolsWith(found: AiSearchResults, near: NearestDate[] = []) {
  const searched: { query: SearchQuery; options: SearchOptions }[] = [];
  const nears: NearDatesAsk[] = [];
  let looks = 0;
  const tools = new AiTools(
    {
      search: (query, options) => {
        searched.push({ query, options: options ?? {} });
        return Promise.resolve(found);
      },
      departuresTo: () => Promise.resolve(['Алматы']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => {
        looks += 1;
        return Promise.resolve({ noSeats: [], nearest: [] });
      },
      nearDates: (_query, _suppliers, ask) => {
        nears.push(ask);
        return Promise.resolve({ rows: near, requests: 1 });
      },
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
  return { tools, searched, nears, looks: () => looks };
}

const INPUT = {
  departure: 'Алматы',
  country: 'Таиланд',
  resorts: [],
  check_in_from: `${Y}-01-07`,
  check_in_to: `${Y}-01-07`,
  nights_from: 6,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Пхукет',
  direction: 'Пхукет',
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const call = (tools: AiTools, more: Record<string, unknown> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);

describe('the flight the customer asks for in search_tours (stage 10, part 34b)', () => {
  it('passes a charter asked and the airline named to the search, nothing of them when none', async () => {
    const { tools, searched, nears } = toolsWith(FOUND);

    await call(tools, { charter_only: true, airline: 'Air Astana' });
    // An input of before, without the fields (the tests, the dialogues of ai-eval).
    await call(tools);
    await call(tools, { charter_only: false, airline: '  ' });

    expect(searched).toHaveLength(3);
    expect(searched[0]!.options).toMatchObject({ charterOnly: true, airline: 'Air Astana' });
    for (const one of searched.slice(1)) {
      expect(one.options).not.toHaveProperty('charterOnly');
      expect(one.options).not.toHaveProperty('airline');
    }
    // One date of departure: no cheaper date beside it is asked (the owner, 2026-11-26).
    expect(nears).toEqual([]);
  });

  it('tells the charters of the whole search, their days near, and the flight asked', async () => {
    const { tools } = toolsWith({
      ...FOUND,
      flights: {
        charterHotels: 0,
        charterDates: [`${Y}-01-08`],
        asked: { name: 'Air Astana', hotels: 1 },
      },
    });

    const result = await call(tools, { airline: 'Air Astana' });

    expect(result.output).toMatchObject({
      status: 'found',
      charter_hotels: 0,
      charter_dates: [`${Y}-01-08`],
      flight_asked: 'Air Astana',
      flight_asked_found: 1,
    });
    expect(result.output).not.toHaveProperty('flight_dates');
    expect(result.output).not.toHaveProperty('cheaper_date');
  });

  it('asks the near dates of the flight asked when nothing of it is found, not the look of any tour', async () => {
    const near: NearestDate[] = [
      { checkIn: `${Y}-01-03`, nights: 7, price: 2_900, currency: 'USD', priceKgs: null },
      { checkIn: `${Y}-01-10`, nights: 7, price: 2_754, currency: 'USD', priceKgs: null },
    ];
    const { tools, nears, looks } = toolsWith(
      {
        ...FOUND,
        total: 0,
        offers: [],
        flights: { charterHotels: 0, asked: { name: 'чартер', hotels: 0 } },
      },
      near,
    );

    const result = await call(tools, { charter_only: true });

    expect(looks()).toBe(0);
    expect(nears).toEqual([
      {
        days: 7,
        nights: { from: 6, to: 7 },
        direction: 'Пхукет',
        destination: 'Пхукет',
        flight: { charter: true, airline: null },
      },
    ]);
    expect(result.output).toMatchObject({
      status: 'nothing_found',
      flight_asked: 'чартер',
      flight_asked_found: 0,
    });
    expect(result.output['flight_dates']).toEqual([
      {
        check_in: `${Y}-01-03`,
        nights: 7,
        return_date: `${Y}-01-10`,
        price_from: formatMoney(2_900, 'USD'),
        other_period: true,
      },
      {
        check_in: `${Y}-01-10`,
        nights: 7,
        return_date: `${Y}-01-17`,
        price_from: formatMoney(2_754, 'USD'),
        other_period: true,
      },
    ]);
    expect(result.output).not.toHaveProperty('nearest_dates');
  });

  it('describes the fields to the model, and no cheaper date', () => {
    const { tools } = toolsWith(FOUND);
    const definition = tools.definitions.find((one) => one.name === 'search_tours')!;
    const description = definition.description ?? '';
    for (const field of [
      'charter_only',
      'airline',
      'flight_asked_found',
      'flight_dates',
      'charter_hotels',
      'charter_dates',
    ]) {
      expect([field, description.includes(field)]).toEqual([field, true]);
    }
    expect(description).not.toContain('cheaper_date');
    expect(JSON.stringify(definition.parameters)).toContain('charter_only');
  });
});
