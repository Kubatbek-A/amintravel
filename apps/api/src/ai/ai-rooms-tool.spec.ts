import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { roomsOf } from './room-search.js';

/*
 * search_tours of a company in several rooms (stage 10, part 13): a search of each party once, the
 * rooms of one hotel put together, the price the sum; a failure of a room's search — no sums.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const stored = (
  id: string,
  adults: number,
  hotel: string,
  room: string,
  price: number,
): StoredOffer => ({
  id,
  searchId: `s${adults}`,
  rank: 1,
  supplierId: 'sup',
  supplierCode: 'samo',
  externalOfferId: `0x${id}`,
  request: {},
  hotelExternalId: hotel,
  hotelName: hotel,
  resortExternalId: 'r',
  resortName: 'Кемер',
  stars: 5,
  category: '5*',
  room,
  meal: 'AI',
  checkIn: '2026-12-05',
  nights: 7,
  adults,
  childrenAges: [],
  price,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'TR: Анталья из Бишкека' },
  hotelKey: `sup:${hotel}`,
  createdAt: new Date('2026-11-19T00:00:00.000Z'),
});

/** The offers of the search of each party, by its id: Sea has rooms for two and one, Sun for two. */
const OFFERS: Record<string, StoredOffer[]> = {
  s2: [stored('a2', 2, 'Sea Hotel', 'Standard', 1000), stored('b2', 2, 'Sun Hotel', 'Family', 900)],
  s1: [stored('a1', 1, 'Sea Hotel', 'Single', 600)],
};

const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-12-01',
  check_in_to: '2026-12-10',
  nights_from: 7,
  nights_to: 7,
  adults: 3,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

/** The tools over OFFERS; `failing` — the search of that many adults fails at every supplier. */
function world(failing?: number) {
  const asked: SearchQuery[] = [];
  const scopes: unknown[] = [];
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const results = (query: SearchQuery): AiSearchResults => {
    const offers = OFFERS[`s${query.adults}`] ?? [];
    return {
      kind: 'results',
      searchId: `s${query.adults}`,
      partial: false,
      cached: false,
      searchedAt: '2026-11-19T00:00:00.000Z',
      suppliers:
        failing === query.adults
          ? [
              {
                supplier: 'samo',
                name: 'SAMO',
                offers: 0,
                outcome: 'failed',
                requests: 1,
                narrowed: false,
                error: 'timeout',
                busy: false,
                skipReason: null,
              },
            ]
          : [],
      total: offers.length,
      offers: offers.map((offer) => toOfferSummary(offer)),
    };
  };
  const tools = new AiTools(
    {
      search: (query) => {
        asked.push(query);
        return Promise.resolve(results(query));
      },
      searchOffers: (searchId, _limit, scope) => {
        scopes.push(scope);
        return Promise.resolve(OFFERS[searchId] ?? []);
      },
      aiList: (_searchId, offers) => {
        listed = offers.map((offer, at) => ({
          ...offer,
          id: `l${at + 1}`,
          searchId: 'list',
          rank: at + 1,
        }));
        return Promise.resolve(listed);
      },
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = ids;
        return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
      },
      find: unused,
      // The offers numbered last, as ConversationOffers places them.
      current: () =>
        Promise.resolve(
          numbered.map((id, at): ShownOffer => {
            const offer = [...listed, ...Object.values(OFFERS).flat()].find(
              (one) => one.id === id,
            )!;
            return { ...offer, number: at + 1, list: 1, index: at + 1, current: true };
          }),
        ),
    },
    settings,
    { create: unused },
    { active: unused },
  );
  return { tools, asked, scopes, listed: () => listed };
}

describe('search_tours of a company in several rooms (stage 10, part 13)', () => {
  it('searches each room, lists the hotels that have every room, the price the sum — the room of each in the answer and in the list', async () => {
    const { tools, asked, listed } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );
    expect(asked.map((query) => [query.adults, query.childrenAges, query.budget])).toEqual([
      [2, [], undefined],
      [1, [], undefined],
    ]);
    expect(result.output).toMatchObject({ status: 'found', found: 1, rooms: 2 });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({
      hotel: 'Sea Hotel',
      price: formatMoney(1600, 'USD'),
      rooms: [
        { party: '2 взрослых', room: 'Standard', meal: 'AI', price: formatMoney(1000, 'USD') },
        { party: '1 взрослый', room: 'Single', meal: 'AI', price: formatMoney(600, 'USD') },
      ],
    });
    expect(result.list?.text).toContain(`Всего за 2 номера: ${formatMoney(1600, 'USD')}`);
    expect(result.list?.text).toContain('👫 3 взрослых');
    expect(result.list?.text).not.toContain('Sun Hotel');
    expect(roomsOf(listed()[0]!.raw)?.map((part) => part.offerId)).toEqual(['a2', 'a1']);
  });

  it('reads the offers of each room by the direction, the destination and the New Year asked', async () => {
    const { tools, scopes } = world();
    await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        direction: 'Анталья',
        new_year: true,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );
    expect(scopes).toEqual([
      { newYear: true, direction: 'Анталья', destination: null },
      { newYear: true, direction: 'Анталья', destination: null },
    ]);
  });

  it('searches a party of two rooms alike once, and lists by the sum', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        adults: 4,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 2, children_ages: [] },
        ],
      }),
      context,
    );
    expect(asked.map((query) => query.adults)).toEqual([2]);
    expect(
      (result.output['offers'] as Record<string, unknown>[]).map((one) => [
        one['hotel'],
        one['price'],
      ]),
    ).toEqual([
      ['Sun Hotel', formatMoney(1800, 'USD')],
      ['Sea Hotel', formatMoney(2000, 'USD')],
    ]);
  });

  it('gives no sums when the search of a room failed', async () => {
    const { tools } = world(1);
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );
    expect(result.error).toBe('rooms_failed');
    expect(result.list).toBeUndefined();
    expect(result.output['message']).toMatch(/не удалось собрать номера/iu);
  });

  it('refuses rooms that are not the party', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 2, children_ages: [] },
        ],
      }),
      context,
    );
    expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
    expect(asked).toEqual([]);
  });

  it('searches the whole party in one room without rooms, as before', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 2 }),
      context,
    );
    expect(asked.map((query) => query.adults)).toEqual([2]);
    expect(result.output).not.toHaveProperty('rooms');
    expect(result.list?.text).not.toContain('🛏');
  });
});
