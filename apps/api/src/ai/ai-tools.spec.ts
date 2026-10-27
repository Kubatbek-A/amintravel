import {
  type OfferSummary,
  type SearchOptionsResponse,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The tools with the catalog's lists given by the test: nothing else is asked. */
const toolsWith = (options: SearchOptionsResponse) =>
  new AiTools(
    { search: unused },
    { options: () => Promise.resolve(options) },
    { number: unused, find: unused },
    settings,
    { create: unused },
    { active: unused },
  );

/** An offer of the results in dollars, without a som rate. */
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Red Castle Hotel',
  resort: 'Шарджа',
  stars: 4,
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'RO',
  checkIn: '2026-11-03',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1524.2,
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

/** Every search the tools asked for: its request and its options. */
const searched: { query: unknown; options: unknown }[] = [];

/** The tools with the results of a search given by the test. */
const toolsFinding = (results: SearchResults) =>
  new AiTools(
    {
      search: (query, options) => {
        searched.push({ query, options });
        return Promise.resolve(results);
      },
    },
    { options: unused },
    {
      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
    },
    settings,
    { create: unused },
    { active: unused },
  );

const SEARCH = {
  departure: null,
  country: 'ОАЭ',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: 100_000,
  budget_currency: 'KGS',
};

describe('the tool search_tours and a budget it could not apply (stage 4, part 7)', () => {
  const results: SearchResults = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: 1,
    offers: [OFFER],
  };
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

  it('tells the model which rates were missing, so it does not call the tours within the budget', async () => {
    const tools = toolsFinding({ ...results, budgetMissingRates: ['USD'] });

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'found',
      budget_missing_rates: ['USD'],
      offers: [
        { offer: 'T1', price: '1 524,20 USD', price_kgs: null, link: null, tour_link: null },
      ],
    });
    // The AI's search: one offer per hotel, the links with the searches of the missing ones.
    expect(searched.at(-1)?.options).toMatchObject({ forAi: true });
    const search = tools.definitions.find((definition) => definition.name === 'search_tours');
    expect(search?.description).toContain('budget_missing_rates');
  });

  it('says nothing of the budget when it applied to every offer', async () => {
    const result = await toolsFinding(results).call(
      'search_tours',
      JSON.stringify(SEARCH),
      context,
    );

    expect(result.output).not.toHaveProperty('budget_missing_rates');
  });
});

describe('the tool get_search_options', () => {
  it('gives the names of the catalog on one line, 100 characters at most', async () => {
    const long = 'Н'.repeat(150);
    const tools = toolsWith({
      departures: ['Бишкек\nи ещё строка'],
      countries: [long, 'Турция'],
      resorts: ['Кемер\u0007'],
      meals: ['  AI  '],
      stars: [4, 5],
      unavailable: null,
    });

    const result = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: 'Турция' }),
      { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' },
    );

    expect(result.error).toBeUndefined();
    expect(result.output).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      departures: ['Бишкек и ещё строка'],
      countries: [`${'Н'.repeat(100)}…`, 'Турция'],
      resorts: ['Кемер'],
      meals: ['AI'],
      stars: [4, 5],
    });
  });
});
