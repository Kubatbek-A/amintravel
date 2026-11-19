import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { AiSearchResults, SearchOptions } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';

/*
 * The days of an occasion (stage 10, part 16: the agency's task 10 of 2026-11-19): «на майские»,
 * «на 8 марта» — the days the trip must hold (`must_include`), the departures found by the code;
 * the dates of the customer's that cannot hold them — told, not changed.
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

/** The next year: the dates of the tests never pass. */
const Y = new Date().getFullYear() + 1;

/** The tools over a search that answers `found`; what it was asked. */
function toolsWith(found: SearchResults) {
  const searched: { query: SearchQuery; options: SearchOptions }[] = [];
  const near: SearchQuery[] = [];
  const tools = new AiTools(
    {
      search: (query, options) => {
        searched.push({ query, options: options ?? {} });
        return Promise.resolve(found);
      },
      departuresTo: () => Promise.resolve(['Бишкек']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
      nearDates: (query: SearchQuery) => {
        near.push(query);
        return Promise.resolve({ rows: [], requests: 1 });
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
  return { tools, searched, near };
}

const MAY = { from: `${Y}-05-01`, to: `${Y}-05-09` };
const INPUT = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: MAY.from,
  check_in_to: MAY.to,
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: null,
  direction: 'Анталия',
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null as string | null,
  must_include: MAY as { from: string; to: string } | null,
  occasion: 'майские' as string | null,
};
const call = (tools: AiTools, more: Partial<typeof INPUT> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);
const OFFER_MAY: OfferSummary = { ...OFFER, checkIn: `${Y}-05-02`, nights: 7 };

describe('the days of an occasion (the agency’s task 10)', () => {
  it('the days of the occasion as the window: the departures that hold them, a week before and after, in the direction chosen', async () => {
    const { tools, searched, near } = toolsWith(resultsOf([OFFER_MAY], { direction: 'Анталия' }));

    const result = await call(tools);

    expect(searched).toHaveLength(1);
    // 7 nights inside 1–9 May: departures of the 30th of April to the 3rd; a week before and after.
    expect(searched[0]!.query.checkIn).toEqual({ from: `${Y}-04-23`, to: `${Y}-05-10` });
    expect(searched[0]!.options).toMatchObject({ occasion: MAY, direction: 'Анталия' });
    expect(searched[0]!.options).not.toHaveProperty('newYear');
    expect(result.output).toMatchObject({
      status: 'found',
      occasion: { name: 'майские', from: MAY.from, to: MAY.to },
    });
    // No near date of another day: it could take the occasion out of the trip.
    expect(near).toHaveLength(0);
    expect(result.output).not.toHaveProperty('cheaper_date');
  });

  it('keeps the dates the customer named when they hold the occasion, refuses them when they do not', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER_MAY]));

    await call(tools, {
      check_in_from: `${Y}-05-01`,
      check_in_to: `${Y}-05-01`,
      return_date: `${Y}-05-08`,
    });
    expect(searched[0]!.query.checkIn).toEqual({ from: `${Y}-05-01`, to: `${Y}-05-01` });
    expect(searched[0]!.options).toMatchObject({ occasion: MAY });

    const outside = await call(tools, {
      check_in_from: `${Y}-04-10`,
      check_in_to: `${Y}-04-10`,
      return_date: `${Y}-04-17`,
    });
    expect(outside.output).toMatchObject({ error: 'bad_request', field: 'must_include' });
    expect(String(outside.output['message'])).toContain('does not hold');
    expect(searched).toHaveLength(1);
  });

  it('refuses an occasion past, longer than 31 days or upside down', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER_MAY]));
    const past = { from: '2020-05-01', to: '2020-05-09' };
    const long = { from: `${Y}-06-01`, to: `${Y}-07-15` };
    const upside = { from: `${Y}-05-09`, to: `${Y}-05-01` };

    for (const days of [past, long, upside]) {
      const result = await call(tools, {
        must_include: days,
        check_in_from: days.from,
        check_in_to: days.to < days.from ? days.from : days.to,
      });
      expect([days, result.output['field']]).toEqual([days, 'must_include']);
    }
    expect(searched).toHaveLength(0);
  });

  it('tells the occasion missed, the price without it and the directions that have it', async () => {
    const { tools } = toolsWith(
      resultsOf([OFFER], {
        occasionMissed: true,
        outsideOccasion: {
          price: 900,
          currency: 'USD',
          priceKgs: null,
          checkIn: `${Y}-04-25`,
          nights: 7,
        },
        occasionElsewhere: [
          {
            name: 'Кемер',
            otherNames: [],
            hotels: 2,
            price: 1_100,
            currency: 'USD',
            priceKgs: null,
            tours: [],
            departureTimes: [],
          },
        ],
      }),
    );

    const result = await call(tools);

    expect(result.output).toMatchObject({
      occasion_missed: true,
      outside_occasion: { check_in: `${Y}-04-25`, nights: 7 },
      occasion_elsewhere: [{ direction: 'Кемер' }],
    });
    expect(result.output).not.toHaveProperty('new_year_missed');
  });

  it('says what to do when no departure after today holds the days', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER_MAY]));
    const day = (shift: number): string =>
      new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);
    const result = await call(tools, {
      must_include: { from: day(-7), to: day(1) },
      check_in_from: day(-7),
      check_in_to: day(1),
    });
    expect(result.output['field']).toBe('must_include');
    expect(JSON.stringify(result.output)).toContain(
      'No departure after today holds these days for these nights: take the next occasion or tell the customer',
    );
    expect(searched).toHaveLength(0);
  });

  it('new_year_missed: the answer is as before, with the directions that have it beside', async () => {
    const elsewhere = [
      {
        name: 'Кемер',
        otherNames: [],
        hotels: 2,
        price: 1_100,
        currency: 'USD',
        priceKgs: null,
        tours: [],
        departureTimes: [],
      },
    ];
    const asked = {
      must_include: null,
      occasion: null,
      new_year: true,
      check_in_from: `${Y - 1}-12-24`,
      check_in_to: `${Y - 1}-12-31`,
    };
    const without = await call(toolsWith(resultsOf([OFFER], { newYearMissed: true })).tools, asked);
    const withElsewhere = await call(
      toolsWith(resultsOf([OFFER], { newYearMissed: true, occasionElsewhere: elsewhere })).tools,
      asked,
    );
    expect(without.output).toMatchObject({ new_year_missed: true });
    expect(without.output).not.toHaveProperty('occasion_elsewhere');
    const { occasion_elsewhere: other, ...rest } = withElsewhere.output;
    expect(other).toMatchObject([{ direction: 'Кемер' }]);
    expect(rest).toEqual(without.output);
  });

  it('new_year: true without must_include — the New Year of before', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]));

    await call(tools, {
      must_include: null,
      occasion: null,
      new_year: true,
      check_in_from: `${Y - 1}-12-24`,
      check_in_to: `${Y - 1}-12-31`,
    });

    expect(searched[0]!.query.checkIn).toEqual({ from: `${Y - 1}-12-24`, to: `${Y - 1}-12-31` });
    expect(searched[0]!.options).toMatchObject({ newYear: true });
    expect(searched[0]!.options).not.toHaveProperty('occasion');
  });
});
