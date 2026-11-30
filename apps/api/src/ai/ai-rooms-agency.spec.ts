import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import type { OfferContents } from '../search/offer-contents.js';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AgencyHotel, AiSearchResults } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The agency's hotels in the list of a company in several rooms (stage 10, part 40 — Phu Quoc of
 * 30.11, two families with children, Crystal Bay answering in part: seven of the agency's hotels
 * had both rooms, none was listed). The list of a family is stored under ids of its own, so the
 * choice of each room's search names none of the offers the rooms are put together of.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const stored = (searchId: string, hotel: string, price: number, adults: number): StoredOffer => ({
  id: `${searchId}-${hotel}`,
  searchId,
  rank: 1,
  supplierId: 'cb',
  supplierCode: 'crystalbay',
  externalOfferId: `0x${hotel}`,
  request: {},
  hotelExternalId: hotel,
  hotelName: hotel,
  resortExternalId: 'r',
  resortName: 'Фукуок',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-09',
  nights: 7,
  adults,
  childrenAges: adults === 2 ? [5] : [9],
  price,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'VN: Фукуок из Бишкека (BLOCK: SCAT)' },
  hotelKey: `cb:${hotel}`,
  createdAt: new Date('2026-11-30T00:00:00.000Z'),
});

/** Twelve hotels with both rooms; the agency's three the dearest — past the 8 places by price. */
const HOTELS = [
  'Cheap',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Muong Thanh Luxury',
  'Mercury',
  'Wyndham Grand',
];
const AGENCY: ReadonlyMap<string, AgencyHotel> = new Map([
  [
    'cb:Muong Thanh Luxury',
    { mark: 'first', note: 'турфирма советует в первую очередь', pick: true },
  ],
  ['cb:Mercury', { mark: 'listed', note: 'семейный', pick: true }],
  ['cb:Wyndham Grand', { mark: 'listed', note: 'в списке турфирмы', pick: true }],
  // Advised last: its note is told, it takes no place of the agency.
  ['cb:Nine', { mark: 'last', note: 'турфирма советует в последнюю очередь', pick: false }],
]);
const OFFERS: Record<string, StoredOffer[]> = {
  family: HOTELS.map((hotel, at) => stored('family', hotel, 3_000 + at * 100, 2)),
  pair: HOTELS.map((hotel, at) => stored('pair', hotel, 2_000 + at * 100, 1)),
};

function world(contents?: Pick<OfferContents, 'chargesFor' | 'forOffer'>) {
  const youngest: (number | null)[] = [];
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const results = (query: SearchQuery): AiSearchResults => {
    const searchId = query.adults === 2 ? 'family' : 'pair';
    const offers = OFFERS[searchId]!;
    return {
      kind: 'results',
      searchId,
      // Crystal Bay did not answer in full (30.11: `timeout`, `partial`).
      partial: true,
      cached: false,
      searchedAt: '2026-11-30T00:00:00.000Z',
      suppliers: [],
      total: offers.length,
      offers: offers.map((offer) => toOfferSummary(offer)),
      // The choice of the family's list — under the ids of its own stored list.
      picks: { 'list-1': 'agency_pick', 'list-2': 'agency_pick' },
      agencyNotes: { 'list-1': 'турфирма советует в первую очередь' },
    };
  };
  const tools = new AiTools(
    {
      search: (query) => Promise.resolve(results(query)),
      searchOffers: (searchId) => Promise.resolve(OFFERS[searchId] ?? []),
      aiList: (_searchId, offers) => {
        listed = offers.map((offer, at) => ({ ...offer, id: `l${at + 1}`, rank: at + 1 }));
        return Promise.resolve(listed);
      },
      agencyHotels: (_searchId, child) => {
        youngest.push(child);
        return Promise.resolve(new Map(AGENCY));
      },
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = ids;
        return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered.map((id, at): ShownOffer => {
            const offer = listed.find((one) => one.id === id)!;
            return { ...offer, number: at + 1, list: 1, index: at + 1, current: true };
          }),
        ),
    },
    settings,
    { create: unused },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
  );
  return { tools, youngest };
}

const SEARCH = {
  departure: null,
  country: 'Вьетнам',
  resorts: [],
  check_in_from: '2027-01-09',
  check_in_to: '2027-01-09',
  nights_from: 7,
  nights_to: 7,
  adults: 3,
  children_ages: [5, 9],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Фукуок',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: [
    { adults: 2, children_ages: [5] },
    { adults: 1, children_ages: [9] },
  ],
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the agency’s hotels in the list of several rooms (stage 10, part 40)', () => {
  it('lists the agency’s hotels that have every room after the cheapest, the supplier answering in part', async () => {
    const { tools, youngest } = world();

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(result.output).toMatchObject({ status: 'found', partial: true, rooms: 2 });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers).toHaveLength(8);
    expect(offers.map((one) => [one['hotel'], one['why']])).toEqual([
      ['Cheap', 'cheapest'],
      ['Two', 'more'],
      ['Three', 'more'],
      ['Four', 'more'],
      ['Five', 'more'],
      ['Muong Thanh Luxury', 'agency_pick'],
      ['Mercury', 'agency_pick'],
      ['Wyndham Grand', 'agency_pick'],
    ]);
    expect(offers.find((one) => one['hotel'] === 'Muong Thanh Luxury')).toMatchObject({
      agency_advice: 'турфирма советует в первую очередь',
    });
    expect(result.list?.text).toContain('Wyndham Grand');
    // The youngest child of the company, for the hotels for adults only.
    expect(youngest).toEqual([5, 5]);
  });

  it('names the cheapest by the total with the required extras: the first of the list', async () => {
    const dear: OfferCharges = {
      status: 'found',
      complete: true,
      tour: 5_000,
      currency: 'USD',
      total: 9_000,
      required: [],
      otherCurrency: [],
      optional: [],
      dinner: null,
    };
    const { tools } = world({
      forOffer: unused,
      // The cheapest by the price of the tour is the dearest with its extras.
      chargesFor: (offers) =>
        Promise.resolve(
          new Map(offers.filter((one) => one.id.includes('Cheap')).map((one) => [one.id, dear])),
        ),
    });

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers[0]).toMatchObject({ hotel: 'Two', why: 'cheapest' });
    expect(offers.find((one) => one['hotel'] === 'Cheap')?.['why']).toBe('more');
  });

  it('gives the agency’s hotels no places of their own when «cheaper» is asked', async () => {
    const { tools } = world();

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, cheaper: true }),
      context,
    );

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['hotel'])).toEqual([
      'Cheap',
      'Two',
      'Three',
      'Four',
      'Five',
      'Six',
      'Seven',
      'Eight',
    ]);
  });
});
