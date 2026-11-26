import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SearchOptions } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';

/*
 * The resorts the model passes beside the direction chosen (stage 10, part 34a: the dialogue of
 * 26.11 — `direction: "Пхукет"` with `resorts: ["Пхукет"]` left the 9 hotels of the town of the
 * name, none of Patong, Karon, Kamala): the direction itself is no resort of it.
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
const FOUND: SearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-26T05:00:00.000Z',
  suppliers: [STATUS],
  total: 1,
  offers: [OFFER],
};

/** The tools over a search that answers FOUND; what it was asked. */
function toolsWith() {
  const searched: { query: SearchQuery; options: SearchOptions }[] = [];
  const tools = new AiTools(
    {
      search: (query, options) => {
        searched.push({ query, options: options ?? {} });
        return Promise.resolve(FOUND);
      },
      departuresTo: () => Promise.resolve(['Алматы']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
      nearDates: () => Promise.resolve({ rows: [], requests: 1 }),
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
  return { tools, searched };
}

const INPUT = {
  departure: 'Алматы',
  country: 'Таиланд',
  resorts: ['Пхукет'],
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
  direction: 'Пхукет' as string | null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const call = (tools: AiTools, more: Partial<typeof INPUT> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);

describe('the direction chosen and the resorts beside it (stage 10, part 34a)', () => {
  it('searches the whole direction when the model passes it as a resort too', async () => {
    const { tools, searched } = toolsWith();

    await call(tools);

    expect(searched).toHaveLength(1);
    expect(searched[0]!.query.resorts).toEqual([]);
    expect(searched[0]!.options.direction).toBe('Пхукет');
  });

  it('keeps a resort within the direction, and the resorts of a search without a direction', async () => {
    const { tools, searched } = toolsWith();

    await call(tools, { resorts: ['Пхукет', 'Патонг'] });
    await call(tools, { direction: null });

    expect(searched.map((one) => one.query.resorts)).toEqual([['Патонг'], ['Пхукет']]);
  });
});
