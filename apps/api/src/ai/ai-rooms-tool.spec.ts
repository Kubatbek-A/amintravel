import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults } from '../search/search.service.js';
import { formatKgs, formatMoney } from './ai-format.js';
import type { AiLeadOutcome } from './ai-leads.js';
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

/**
 * The tools over OFFERS; `failing` — the search of that many adults fails at every supplier;
 * `lead` — what AiLeads answers (stage 10, part 18).
 */
function world(failing?: number, lead?: AiLeadOutcome) {
  const asked: SearchQuery[] = [];
  const scopes: unknown[] = [];
  // The searches running at once, and the most of them (stage 10, part 18: one at a time).
  let running = 0;
  let most = 0;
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
      search: async (query) => {
        asked.push(query);
        running += 1;
        most = Math.max(most, running);
        await new Promise((done) => setTimeout(done, 1));
        running -= 1;
        return results(query);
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
      // An offer of the list by its number (stage 10, part 18: create_lead).
      find: (_conversationId, label) => {
        const at = Number(/\d+/u.exec(label)?.[0] ?? 0);
        const offer = listed[at - 1];
        return Promise.resolve(
          offer === undefined
            ? undefined
            : { ...offer, number: at, list: 1, index: at, current: true },
        );
      },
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
    { create: () => (lead === undefined ? unused() : Promise.resolve(lead)) },
    { active: () => Promise.resolve(new Map()) },
  );
  return { tools, asked, scopes, listed: () => listed, most: () => most };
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
    // Stage 10, part 18: rooms alike — the price of a room, as the list has it; the sum aside.
    expect(
      (result.output['offers'] as Record<string, unknown>[]).map((one) => [
        one['hotel'],
        one['price'],
        one['same_rooms'],
        one['room_party'],
        one['total_all_rooms'],
        one['rooms'],
      ]),
    ).toEqual([
      ['Sun Hotel', formatMoney(900, 'USD'), 2, '2 взрослых', formatMoney(1800, 'USD'), undefined],
      ['Sea Hotel', formatMoney(1000, 'USD'), 2, '2 взрослых', formatMoney(2000, 'USD'), undefined],
    ]);
    expect(result.list?.text).toContain('👫 цена за один номер на 2 взрослых\nНомеров нужно: 2\n');
    expect(result.list?.text).not.toContain('🛏');
    expect(result.list?.text).not.toContain('Всего за');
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

describe('search_tours of a group in up to five rooms (stage 10, part 18)', () => {
  const TWO_ROOM = { adults: 2, children_ages: [] };

  it('searches five rooms of ten adults — over the limits of a party — once, the list of one room', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 10, rooms: Array.from({ length: 5 }, () => TWO_ROOM) }),
      context,
    );
    expect(asked.map((query) => query.adults)).toEqual([2]);
    expect(result.output).toMatchObject({ status: 'found', rooms: 5 });
    expect(result.list?.text).toContain('Номеров нужно: 5');
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      price: formatMoney(900, 'USD'),
      same_rooms: 5,
      total_all_rooms: formatMoney(4500, 'USD'),
    });
  });

  it('takes four children of two families, three at most in a room, and six rooms not at all', async () => {
    const { tools, asked } = world();
    const families = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        adults: 4,
        children_ages: [5, 7, 4, 6],
        rooms: [
          { adults: 2, children_ages: [5, 7] },
          { adults: 2, children_ages: [4, 6] },
        ],
      }),
      context,
    );
    expect(families.output).toMatchObject({ status: 'found', rooms: 2 });
    expect(asked.map((query) => query.childrenAges)).toEqual([
      [5, 7],
      [4, 6],
    ]);
    const six = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 12, rooms: Array.from({ length: 6 }, () => TWO_ROOM) }),
      context,
    );
    expect(six.output).toMatchObject({ error: 'bad_request' });
    expect(asked).toHaveLength(2);
  });

  it('refuses a party over the limits of a room without rooms', async () => {
    const { tools, asked } = world();
    for (const party of [
      { adults: 10, children_ages: [] },
      { adults: 4, children_ages: [3, 5, 7, 9] },
    ]) {
      const result = await tools.call(
        'search_tours',
        JSON.stringify({ ...SEARCH, ...party }),
        context,
      );
      expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
    }
    expect(asked).toEqual([]);
  });

  it('begins no search of a party after 150 seconds: rooms_failed, no sums', async () => {
    const { tools, asked } = world();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (asked.length >= 1 ? 151_000 : 0));
    try {
      const result = await tools.call(
        'search_tours',
        JSON.stringify({ ...SEARCH, rooms: [TWO_ROOM, { adults: 1, children_ages: [] }] }),
        context,
      );
      expect(result.error).toBe('rooms_failed');
      expect(asked).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
  });

  it('searches the parties one at a time', async () => {
    const { tools, asked, most } = world();
    await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: [TWO_ROOM, { adults: 1, children_ages: [] }] }),
      context,
    );
    expect(asked).toHaveLength(2);
    expect(most()).toBe(1);
  });

  it('tells the price of a room of rooms alike in create_lead — the new one and the one of the lead — the sum aside', async () => {
    const alike = { ...SEARCH, adults: 6, rooms: [TWO_ROOM, TWO_ROOM, TWO_ROOM] };
    const take = JSON.stringify({
      offer: '№1',
      list: null,
      customer_name: 'Айгуль Садыкова',
      accepted_price: null,
      children_ages_assumed: null,
    });
    const changed = world(undefined, {
      kind: 'price_changed',
      price: 2_700,
      currency: 'USD',
      newPrice: 3_300,
      newPriceKgs: 288_750,
      rooms: 3,
    });
    const told = { ...context, pricesTold: new Set<string>() };
    await changed.tools.call('search_tours', JSON.stringify(alike), told);
    expect((await changed.tools.call('create_lead', take, told)).output).toMatchObject({
      status: 'price_changed',
      price: formatMoney(900, 'USD'),
      new_price: formatMoney(1_100, 'USD'),
      new_price_kgs: formatKgs(96_250),
      same_rooms: 3,
      new_total_all_rooms: formatMoney(3_300, 'USD'),
    });
    // Both the price of a room and the sum are told, not yet answered.
    for (const price of [1_100, 3_300]) {
      const again = JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: formatMoney(price, 'USD'),
        children_ages_assumed: null,
      });
      expect((await changed.tools.call('create_lead', again, told)).output).toMatchObject({
        error: 'price_not_answered',
      });
    }
    const made = world(undefined, {
      kind: 'created',
      leadId: 'lead',
      status: 'new',
      recheck: 'same',
      price: 2_700,
      currency: 'USD',
      priceKgs: null,
    });
    await made.tools.call('search_tours', JSON.stringify(alike), context);
    expect((await made.tools.call('create_lead', take, context)).output).toMatchObject({
      status: 'created',
      price: formatMoney(900, 'USD'),
      same_rooms: 3,
      total_all_rooms: formatMoney(2_700, 'USD'),
    });
  });
});
