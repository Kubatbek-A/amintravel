import {
  type OfferChoice,
  type SearchQuery,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults } from '../search/search.service.js';
import { formatKgs, formatMoney } from './ai-format.js';
import type { AiLeadOutcome } from './ai-leads.js';
import {
  AiTools,
  ONLY_ROOM_ONLY,
  ROOMS_ASK,
  ROOMS_NOTHING_FLIGHT,
  roomsToAsk,
} from './ai-tools.js';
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

/** What the tools have besides (stage 10, part 24). */
interface More {
  /** SearchService.nearDates. */
  nearDates?: ConstructorParameters<typeof AiTools>[0]['nearDates'];
  /** OfferContents.listFlights. */
  listFlights?: NonNullable<ConstructorParameters<typeof AiTools>[13]>['listFlights'];
  /** The direction each search found (stage 10, part 3). */
  direction?: string;
  /** Every search found nothing but the offers without a meal (stage 10, part 42). */
  roomOnly?: boolean;
  /** Only the search of this many adults finds nothing but them (stage 10, part 42). */
  roomOnlyOf?: number;
  /** The variants each search studied, by its id (stage 10, part 42: `choices`, offersByIds). */
  studied?: Record<string, StoredOffer[]>;
  /** What each search has of the flights (stage 10, part 42: the airline asked of the rooms). */
  flights?: AiSearchResults['flights'];
  /** The offers of each search by its id, instead of OFFERS (stage 10, part 92). */
  offers?: Record<string, StoredOffer[]>;
}

/**
 * The tools over OFFERS; `failing` — the search of that many adults fails at every supplier;
 * `lead` — what AiLeads answers (stage 10, part 18); `more` — the dates, the flights and the
 * direction (stage 10, part 24).
 */
function world(failing?: number, lead?: AiLeadOutcome, more: More = {}) {
  const asked: SearchQuery[] = [];
  // The options of each search (stage 10, part 42).
  const options: unknown[] = [];
  const scopes: unknown[] = [];
  // The searches running at once, and the most of them (stage 10, part 18: one at a time).
  let running = 0;
  let most = 0;
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const results = (query: SearchQuery): AiSearchResults => {
    const offers = (more.offers ?? OFFERS)[`s${query.adults}`] ?? [];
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
      ...(more.direction === undefined ? {} : { direction: more.direction }),
      ...(more.roomOnly === true || more.roomOnlyOf === query.adults
        ? { onlyRoomOnly: true as const }
        : {}),
      ...(more.studied?.[`s${query.adults}`] === undefined
        ? {}
        : {
            choices: Object.fromEntries(
              more.studied[`s${query.adults}`]!.map((one) => [one.id, {} as OfferChoice]),
            ),
          }),
      ...(more.flights === undefined ? {} : { flights: more.flights }),
    };
  };
  const tools = new AiTools(
    {
      search: async (query, asking) => {
        asked.push(query);
        options.push(asking);
        running += 1;
        most = Math.max(most, running);
        await new Promise((done) => setTimeout(done, 1));
        running -= 1;
        return results(query);
      },
      searchOffers: (searchId, _limit, scope) => {
        scopes.push(scope);
        return Promise.resolve((more.offers ?? OFFERS)[searchId] ?? []);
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
      ...(more.nearDates === undefined ? {} : { nearDates: more.nearDates }),
      ...(more.studied === undefined
        ? {}
        : {
            offersByIds: (ids: readonly string[]) =>
              Promise.resolve(
                Object.values(more.studied!)
                  .flat()
                  .filter((one) => ids.includes(one.id)),
              ),
          }),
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
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      forOffer: unused,
      ...(more.listFlights === undefined ? {} : { listFlights: more.listFlights }),
    },
  );
  return { tools, asked, options, scopes, listed: () => listed, most: () => most };
}

describe('the rooms of a big company asked before the first search (stage 10, part 42)', () => {
  it.each([
    [3, [], true],
    [2, [16, 9], true],
    [2, [21, 16, 9], true],
    [2, [3, 5, 7], true],
    [2, [5, 9], false],
    [2, [], false],
    [1, [12], false],
    [1, [3, 5], false],
    // Stage 10, part 51 (the first rule of the owner: «больше чем 2 и непонятно»): three of 12 and
    // over — the rooms asked.
    [2, [14], true],
    [1, [13, 15], true],
    [2, [12], true],
    [2, [11], false],
  ] as const)('%i adults and children %j — asked: %s', (adults, ages, asked) => {
    expect(roomsToAsk(adults, ages)).toBe(asked);
  });

  it('tells the model not to ask the rooms a second time and not to call a family a big company', () => {
    expect(ROOMS_ASK).toContain('не переспрашивай');
    expect(ROOMS_ASK).not.toMatch(/Компания большая/u);
  });

  it('asks the rooms of three adults, no search; «в одном номере» — the search', async () => {
    const { tools, asked } = world();
    const unknown = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(unknown.output).toEqual({
      status: 'rooms_unknown',
      party: '3 взрослых',
      message: ROOMS_ASK,
    });
    expect(asked).toEqual([]);

    const one = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, one_room: true }),
      context,
    );
    expect(one.output['status']).not.toBe('rooms_unknown');
    expect(asked[0]?.adults).toBe(3);
  });
});

describe('search_tours of rooms with the flight asked, and without a meal (stage 10, part 42)', () => {
  const ROOMS = [
    { adults: 2, children_ages: [] },
    { adults: 1, children_ages: [] },
  ];

  it('asks the search of every room for the airline named, and tells what was asked', async () => {
    const { tools, options } = world(undefined, undefined, {
      flights: { charterHotels: 0, asked: { name: 'Flydubai', hotels: 1 } },
    });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: ROOMS, airline: 'Flydubai' }),
      context,
    );

    expect(options).toEqual([
      expect.objectContaining({ airline: 'Flydubai' }),
      expect.objectContaining({ airline: 'Flydubai' }),
    ]);
    expect(result.output).toMatchObject({
      status: 'found',
      flight_asked: 'Flydubai',
      flight_asked_found: 1,
    });
  });

  it('says so when no hotel has every room with the airline asked', async () => {
    const { tools } = world(undefined, undefined, {
      flights: { charterHotels: 0, asked: { name: 'Flydubai', hotels: 0 } },
    });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        adults: 5,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 3, children_ages: [] },
        ],
        airline: 'Flydubai',
      }),
      context,
    );

    expect(result.output).toMatchObject({
      status: 'nothing_found',
      rooms_not_matched: true,
      flight_asked: 'Flydubai',
      message: ROOMS_NOTHING_FLIGHT,
    });
  });

  it('takes the variant a room’s search studied for the child, and tells how the child sleeps of each room', async () => {
    const family: StoredOffer = {
      ...stored('v2', 2, 'Sea Hotel', 'Family Suite', 950),
      childrenAges: [9],
      raw: { tour: 'TR: Анталья из Бишкека', placement: '2ADL+1 CHD EXB (2-11.99)' },
    };
    const { tools } = world(undefined, undefined, { studied: { s2: [family] } });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        children_ages: [9],
        rooms: [
          { adults: 2, children_ages: [9] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers[0]).toMatchObject({
      hotel: 'Sea Hotel',
      rooms: [
        { party: '2 взрослых, 1 ребёнок (9 лет)', room: 'Family Suite', child_bed: 'own' },
        { party: '1 взрослый', room: 'Single' },
      ],
    });
    expect((offers[0]!['rooms'] as Record<string, unknown>[])[1]).not.toHaveProperty('child_bed');
    expect(offers[0]).not.toHaveProperty('child_bed');
    // Stage 10, part 67: no word of a bed in a list of hotels — the model has child_bed.
    expect(result.list?.text).toContain('Family Suite, AI - ');
    expect(result.list?.text).not.toContain('спальное место');
  });

  it('puts no room together of one the party does not sleep in (stage 10, part 92)', async () => {
    const noBed: StoredOffer = {
      ...stored('v2', 2, 'Sea Hotel', 'Standard', 800),
      childrenAges: [5, 8],
      raw: { tour: 'TR: Анталья из Бишкека', placement: '2+2(2-11,99) No EXB' },
    };
    const { tools } = world(undefined, undefined, {
      offers: { s2: [noBed], s1: [stored('a1', 1, 'Sea Hotel', 'Single', 600)] },
    });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        children_ages: [5, 8],
        rooms: [
          { adults: 2, children_ages: [5, 8] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'nothing_found', rooms_not_matched: true });
  });

  it('tells nothing but the offers without a meal of the rooms, no list', async () => {
    const { tools } = world(undefined, undefined, { roomOnly: true });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: ROOMS }),
      context,
    );

    expect(result.output).toEqual({ status: 'only_room_only', rooms: 2, message: ONLY_ROOM_ONLY });
    expect(result.list).toBeUndefined();
  });

  it('tells it too when only one of the rooms has nothing but the offers without a meal, no list', async () => {
    const { tools } = world(undefined, undefined, { roomOnlyOf: 1 });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: ROOMS }),
      context,
    );

    expect(result.output).toEqual({ status: 'only_room_only', rooms: 2, message: ONLY_ROOM_ONLY });
    expect(result.list).toBeUndefined();
  });

  it('tells nothing but the offers without a meal of one room, the price «от», no list', async () => {
    const { tools } = world(undefined, undefined, { roomOnly: true });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 2 }),
      context,
    );

    expect(result.output).toEqual({
      status: 'only_room_only',
      found: 2,
      price_from: formatMoney(900, 'USD'),
      message: ONLY_ROOM_ONLY,
    });
    expect(result.list).toBeUndefined();
  });
});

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

  it('names the resort the customer named that the list of the rooms has none of (stage 10, part 39)', async () => {
    const { tools } = world();
    const rooms = [
      { adults: 2, children_ages: [] },
      { adults: 1, children_ages: [] },
    ];
    const two = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, resorts: ['Кемер', 'Белек'], rooms }),
      context,
    );
    const one = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, resorts: ['Кемер'], rooms }),
      context,
    );
    expect(two.output['resorts_missing']).toEqual(['Белек']);
    expect(one.output).not.toHaveProperty('resorts_missing');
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
        JSON.stringify({ ...SEARCH, ...party, one_room: true }),
        context,
      );
      expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
    }
    expect(asked).toEqual([]);
  });

  it('begins no search of a party after 300 seconds: rooms_failed, no sums (stage 10, part 40)', async () => {
    const { tools, asked } = world();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (asked.length >= 1 ? 301_000 : 0));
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
      customer_phone: null,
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
        customer_phone: null,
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

describe('the dates, the flights and the head of a search of several rooms (stage 10, part 24)', () => {
  const TWO = { adults: 2, children_ages: [] };
  const SIX = { ...SEARCH, adults: 6, rooms: [TWO, TWO, TWO] };
  const row = (checkIn: string, price: number) => ({
    checkIn,
    nights: 7,
    price,
    currency: 'USD',
    priceKgs: null,
  });

  it('gives the dates of the window of the first room — the price of one room — and asks the flights of the list', async () => {
    const near: { adults: number; reserve: number | undefined }[] = [];
    const asked: boolean[] = [];
    const { tools } = world(undefined, undefined, {
      nearDates: (query, _searched, ask) => {
        near.push({ adults: query.adults, reserve: ask.reserve });
        return Promise.resolve({
          rows: [row('2026-12-01', 950), row('2026-12-05', 900), row('2026-12-08', 990)],
          requests: 1,
        });
      },
      listFlights: (_offers, _waitMs, options) => {
        asked.push(options.ask);
        return Promise.resolve(undefined);
      },
    });

    const result = await tools.call('search_tours', JSON.stringify(SIX), context);

    expect(near).toEqual([{ adults: 2, reserve: 1 }]);
    expect(result.output).toMatchObject({
      status: 'found',
      rooms: 3,
      dates: [
        `2026-12-01: от ${formatMoney(950, 'USD')}`,
        `2026-12-05: от ${formatMoney(900, 'USD')}`,
        `2026-12-08: от ${formatMoney(990, 'USD')}`,
      ],
      cheapest_dates: [
        { check_in: '2026-12-05', price: formatMoney(900, 'USD') },
        { check_in: '2026-12-01', price: formatMoney(950, 'USD') },
        { check_in: '2026-12-08', price: formatMoney(990, 'USD') },
      ],
      dates_room: '2 взрослых',
    });
    expect(asked).toEqual([true]);
  });

  it('lists the rooms when the request of the dates fails', async () => {
    const { tools } = world(undefined, undefined, {
      nearDates: () => Promise.reject(new Error('down')),
    });

    const result = await tools.call('search_tours', JSON.stringify(SIX), context);

    expect(result.output).toMatchObject({ status: 'found', rooms: 3 });
    expect(result.list?.text).toContain('Бишкека');
  });

  it('gives no dates over the New Year', async () => {
    const near: number[] = [];
    const { tools } = world(undefined, undefined, {
      nearDates: (query) => {
        near.push(query.adults);
        return Promise.resolve({ rows: [row('2026-12-01', 950)], requests: 1 });
      },
    });

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SIX, new_year: true }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'found' });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('dates_room');
    expect(near).toEqual([]);
  });

  it('heads the list with the customer’s destination when the direction found is no place in Russian letters', async () => {
    const { tools } = world(undefined, undefined, { direction: 'о. Хайнань' });

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SIX, country: 'Китай', destination: 'Хайнань' }),
      context,
    );

    expect(result.list?.text.split('\n')[1]).toBe('Хайнань из Бишкека');
  });
});
