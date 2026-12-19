import {
  type SearchQuery,
  type SearchResponse,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { SearchOptions } from '../search/search.service.js';
import { AiTools, nearWindows, ONLY_ROOM_ONLY, ROOMS_ASK } from './ai-tools.js';
import { currentPlaced, findPlaced, placeOffers, type ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const TODAY = dateIn(SEARCH_TIME_ZONE, new Date());
const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

/** The owner's case: Wyndham Dubai Marina, at both suppliers. */
const WYNDHAM: HotelCandidate = {
  key: `${KOMPAS}:7001`,
  name: 'WYNDHAM DUBAI MARINA',
  stars: '4*',
  resort: 'Дубай',
  country: 'ОАЭ',
  at: [
    { supplierId: KOMPAS, hotelExternalId: '7001' },
    { supplierId: CRYSTAL, hotelExternalId: '8001' },
  ],
  exact: false,
};
const GARDEN: HotelCandidate = {
  ...WYNDHAM,
  key: `${KOMPAS}:7002`,
  name: 'Wyndham Garden Ajman',
  resort: 'Аджман',
  at: [{ supplierId: KOMPAS, hotelExternalId: '7002' }],
};

let made = 0;
/** An offer of the hotel on `checkIn` at `price`, of the search `searchId`. */
const offerOn = (searchId: string, checkIn: string, price: number): StoredOffer => {
  made += 1;
  return {
    id: `019244c8-9f2e-7f1a-8a5b-${String(made).padStart(12, '0')}`,
    searchId,
    rank: made,
    supplierId: KOMPAS,
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: '7001',
    hotelName: 'WYNDHAM DUBAI MARINA',
    resortExternalId: '90',
    resortName: 'Дубай',
    stars: 4,
    category: '4*',
    room: 'Standard Room',
    meal: 'BB',
    checkIn,
    nights: 7,
    adults: 2,
    childrenAges: [],
    price,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    raw: { tour: 'AE: Дубай из Бишкека (BLOCK: Flydubai)' },
    hotelKey: null,
    createdAt: new Date(),
  };
};

/** What the search finds: by the call — the customer's dates, then the nearest ones. */
type Supply =
  | 'found'
  | 'other_dates'
  | 'none'
  | 'failed'
  | 'near_failed'
  | 'not_from_bishkek'
  // Stage 10, part 42: the offers of the customer's dates are without a meal only.
  | 'room_only';

/**
 * The tools over a finder giving `hotels` and a search that finds as `supply` says; the searches
 * asked, and the offers of the conversation placed in lists as ConversationOffers places them.
 */
function world(
  hotels: HotelCandidate[],
  supply: Supply,
  stopped = '',
  own: Partial<Record<SettingKey, unknown>> = {},
) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  const asked: { name: string; where: unknown }[] = [];
  const offers = new Map<string, StoredOffer>();
  const shown: (StoredOffer & { number: number; shownAt: Date })[] = [];
  let showings = 0;
  const placed = (): ShownOffer[] => placeOffers(shown);
  const settings = {
    get: (key: SettingKey) =>
      Promise.resolve(
        key === 'ai.stoppedDestinations'
          ? { countries: stopped, reason: 'визовый режим' }
          : Object.hasOwn(own, key)
            ? own[key]
            : settingDefinition(key).default,
      ),
  } as never;
  const search = {
    search: (query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> => {
      searches.push({ query, options });
      const searchId = `search-${searches.length}`;
      // Sold from Almaty only (stage 9, part 3).
      if (supply === 'not_from_bishkek' && query.departure === 'Бишкек') {
        return Promise.resolve({
          kind: 'unknown',
          field: 'country',
          values: [query.country],
          options: ['Турция'],
        });
      }
      const near = options.hotel?.windows !== undefined;
      const failing = supply === 'failed' || (supply === 'near_failed' && near);
      const rows =
        (supply === 'found' || supply === 'not_from_bishkek' || supply === 'room_only') && !near
          ? [
              offerOn(searchId, query.checkIn.from, 1_250),
              offerOn(searchId, addDays(query.checkIn.from, 2), 1_190),
            ]
          : supply === 'other_dates' && near
            ? [
                offerOn(searchId, options.hotel!.windows![1]!.to, 1_310),
                offerOn(searchId, options.hotel!.windows![0]!.from, 1_280),
              ]
            : [];
      for (const row of rows) offers.set(row.id, row);
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: new Date().toISOString(),
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            outcome: failing ? 'failed' : 'ok',
            requests: 1,
            offers: rows.length,
            narrowed: false,
            error: failing ? 'timeout' : null,
            busy: false,
            skipReason: null,
          },
        ],
        total: rows.length,
        offers: rows.map((row) =>
          toOfferSummary(row, 'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html', null),
        ),
        ...(supply === 'room_only' && options.withRoomOnly !== true
          ? { onlyRoomOnly: true as const }
          : {}),
      });
    },
    departuresTo: () => Promise.resolve(['Алматы']),
  };
  const tools = new AiTools(
    search,
    { options: unused },
    {
      number: (_c, ids) => {
        const shownAt = new Date((showings += 1));
        for (const id of ids) {
          if (shown.some((one) => one.id === id)) continue;
          shown.push({ ...offers.get(id)!, number: shown.length + 1, shownAt });
        }
        return Promise.resolve(
          new Map(shown.map((one) => [one.id, one.number] as [string, number])),
        );
      },
      find: (_c, label, list) => Promise.resolve(findPlaced(placed(), label, list ?? null)),
      current: () => Promise.resolve(currentPlaced(placed())),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      find: (name, where) => {
        asked.push({ name, where });
        return Promise.resolve(hotels);
      },
    },
  );
  return { tools, searches, asked, placed };
}

const CHECK_IN = { from: addDays(TODAY, 40), to: addDays(TODAY, 40) };
const ask = (
  tools: AiTools,
  extra: Record<string, unknown> = {},
  context: { conversationId: string; language?: 'ru' | 'ky' } = CONTEXT,
) =>
  tools.call(
    'find_hotel_tours',
    JSON.stringify({
      hotel: 'Wyndham Marina',
      country: null,
      resort: null,
      departure: null,
      check_in_from: CHECK_IN.from,
      check_in_to: CHECK_IN.to,
      nights_from: 7,
      nights_to: 7,
      adults: 2,
      children_ages: [],
      ...extra,
    }),
    context,
  );

describe('find_hotel_tours of a big company (stage 10, part 42)', () => {
  it('asks the rooms first, no search; «в одном номере» — the search', async () => {
    const { tools, searches } = world([WYNDHAM], 'found');

    const unknown = await ask(tools, { adults: 4 });
    expect(unknown.output).toEqual({
      status: 'rooms_unknown',
      party: '4 взрослых',
      message: ROOMS_ASK,
    });
    expect(searches).toEqual([]);

    const one = await ask(tools, { adults: 4, one_room: true });
    expect(one.output['status']).toBe('found');
  });
});

describe('find_hotel_tours without a meal (stage 10, part 42)', () => {
  it('tells the hotel has nothing but the offers without a meal, no list; asked for them — the list', async () => {
    const { tools, searches } = world([WYNDHAM], 'room_only');

    const only = await ask(tools);
    const shown = await ask(tools, { room_only: true });

    expect(only.output).toMatchObject({
      status: 'only_room_only',
      hotel: { name: 'Wyndham Dubai Marina' },
      found: 2,
      price_from: expect.stringContaining('190 USD') as string,
      message: ONLY_ROOM_ONLY,
    });
    expect(only.list).toBeUndefined();
    expect(searches[0]!.options.withRoomOnly).toBeUndefined();
    expect(shown.output['status']).toBe('found');
    expect(searches[1]!.options).toMatchObject({ withRoomOnly: true });
  });
});

describe('the tool find_hotel_tours (stage 9, part 1)', () => {
  it('finds the hotel named and its offers on the customer’s dates: a new list from №1, the dates of one hotel', async () => {
    const { tools, searches, asked, placed } = world([WYNDHAM], 'found');

    const result = await ask(tools, { country: 'ОАЭ' });

    expect(asked).toEqual([{ name: 'Wyndham Marina', where: { country: 'ОАЭ', resort: null } }]);
    expect(searches).toHaveLength(1);
    expect(searches[0]!.query).toMatchObject({
      departure: 'Бишкек',
      country: 'ОАЭ',
      resorts: [],
      meals: [],
      stars: [],
      checkIn: CHECK_IN,
    });
    expect(searches[0]!.query.budget).toBeUndefined();
    expect(searches[0]!.options).toMatchObject({
      conversationId: CONTEXT.conversationId,
      forAi: true,
      hotel: { key: WYNDHAM.key, at: WYNDHAM.at },
    });
    expect(result.output).toMatchObject({
      status: 'found',
      hotel: { name: 'Wyndham Dubai Marina', stars: '4*', resort: 'Дубай', country: 'ОАЭ' },
      customer_gets_list: true,
    });
    expect(String(result.output['message'])).toContain('Это подборка одного отеля по датам вылета');
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => [offer['offer'], offer['check_in'], offer['price']])).toEqual([
      ['№1', CHECK_IN.from, '1 250 USD'],
      ['№2', addDays(CHECK_IN.from, 2), '1 190 USD'],
    ]);
    expect(offers[0]).toMatchObject({ nights: 7, room: 'Standard Room', meal: 'BB' });
    expect(result.list).toMatchObject({ kind: 'hotel_dates', count: 2 });
    expect(result.list!.text).toContain('№2 ');
    expect(findPlaced(placed(), '№2')?.price).toBe(1_190);
  });

  it('marks a date with the night of the New Year in the trip (stage 9, part 3)', async () => {
    const { tools } = world([WYNDHAM], 'found');
    const year = Number(TODAY.slice(0, 4)) + 1;

    // 29.12 + 7 — the New Year in the trip; 31.12 + 7 — too.
    const result = await ask(tools, {
      check_in_from: `${year}-12-29`,
      check_in_to: `${year}-12-29`,
    });

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['over_new_year'])).toEqual([true, true]);
  });

  it('writes the dates of the hotel in Kyrgyz when the turn is (stage 10, part 37b)', async () => {
    const { tools } = world([WYNDHAM], 'found');

    const result = await ask(tools, { country: 'ОАЭ' }, { ...CONTEXT, language: 'ky' });

    const text = result.list!.text;
    expect(text.split('\n')[0]).toMatch(/, Бишкектен учуу$/u);
    expect(text).toContain('\n👫 2 чоң киши\n');
    expect(text).toContain(' - 7 түн - ');
    expect(text).not.toMatch(/взросл|ноч|вылет/u);
  });

  it('searches the hotel from the city of the setting when the customer’s does not sell its country (stage 9, part 3)', async () => {
    const { tools, searches } = world([WYNDHAM], 'not_from_bishkek');

    const result = await ask(tools);

    expect(searches.map((one) => one.query.departure)).toEqual(['Бишкек', 'Алматы']);
    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.list!.text).toContain('из Алматы');
  });

  it('looks a month after and a month before at once when the customer’s dates have none, and lists the nearest dates', async () => {
    const { tools, searches } = world([WYNDHAM], 'other_dates');

    const result = await ask(tools);

    // The customer's dates, then both windows of the nearest dates in one search: three windows.
    expect(searches).toHaveLength(2);
    expect(searches[0]!.options.hotel?.windows).toBeUndefined();
    const windows = searches[1]!.options.hotel!.windows!;
    expect(windows).toEqual(nearWindows(CHECK_IN, TODAY));
    expect(windows).toEqual([
      { from: addDays(CHECK_IN.to, 1), to: addDays(CHECK_IN.to, 31) },
      { from: addDays(CHECK_IN.from, -31), to: addDays(CHECK_IN.from, -1) },
    ]);
    expect(searches[1]!.query.checkIn).toEqual({
      from: addDays(CHECK_IN.from, -31),
      to: addDays(CHECK_IN.to, 31),
    });
    expect(result.output).toMatchObject({ status: 'found_other_dates', customer_gets_list: true });
    expect(String(result.output['message'])).toContain('search_tours не вызывай');
    expect(String(result.output['message'])).toContain(
      '«На ваши даты мест нет, ближайшие даты - …»',
    );
    expect(result.list).toMatchObject({ kind: 'hotel_dates', count: 2 });
    expect(result.list!.text.match(/^№\d/gmu)).toHaveLength(2);
  });

  it('says so when neither the customer’s dates nor the nearest have the hotel, and sends no list', async () => {
    const { tools, searches } = world([WYNDHAM], 'none');

    const result = await ask(tools);

    expect(searches).toHaveLength(2);
    expect(result.output).toMatchObject({
      status: 'nothing_found',
      hotel: { name: 'Wyndham Dubai Marina' },
      searched: CHECK_IN,
    });
    expect(String(result.output['message'])).toContain('на месяц до и после');
    expect(result.list).toBeUndefined();
  });

  it('asks which hotel when the name fits several, searching nothing', async () => {
    const { tools, searches } = world([WYNDHAM, GARDEN], 'found');

    const result = await ask(tools, { hotel: 'Wyndham' });

    expect(searches).toEqual([]);
    expect(result.output).toMatchObject({
      status: 'several_hotels',
      hotels: [
        { name: 'Wyndham Dubai Marina', resort: 'Дубай', country: 'ОАЭ' },
        { name: 'Wyndham Garden Ajman', resort: 'Аджман', country: 'ОАЭ' },
      ],
    });
    expect(result.list).toBeUndefined();
  });

  it('takes the one hotel whose name is exactly the request, among others', async () => {
    const { tools, searches } = world([{ ...WYNDHAM, exact: true }, GARDEN], 'found');

    const result = await ask(tools);

    expect(searches).toHaveLength(1);
    expect(result.output['status']).toBe('found');
  });

  it('says the hotel is not in the catalogs, searching nothing', async () => {
    const { tools, searches } = world([], 'found');

    const result = await ask(tools, { hotel: 'Солнечный Берег Делюкс' });

    expect(searches).toEqual([]);
    expect(result.output).toMatchObject({ status: 'hotel_unknown' });
    expect(String(result.output['message'])).toContain('Такого отеля нет в каталогах');
  });

  it('does not search a direction not sold now', async () => {
    const asked = world([WYNDHAM], 'found', 'ОАЭ');

    const named = await ask(asked.tools, { country: 'ОАЭ' });
    const found = await ask(asked.tools);

    expect(named.output['status']).toBe('destination_stopped');
    expect(found.output['status']).toBe('destination_stopped');
    expect(asked.searches).toEqual([]);
  });

  it('fails when every supplier failed, looking at no other dates', async () => {
    const { tools, searches } = world([WYNDHAM], 'failed');

    const result = await ask(tools);

    expect(result.error).toBe('all_suppliers_failed');
    expect(String(result.output['message'])).toContain('handoff_to_human');
    // The manager's note says why: the suppliers, not «the AI cannot help».
    expect(String(result.output['message'])).toContain('reason suppliers_failed');
    expect(searches).toHaveLength(1);
  });

  it('fails, not «nothing on sale», when every supplier failed on the nearest dates', async () => {
    const { tools, searches } = world([WYNDHAM], 'near_failed');

    const result = await ask(tools);

    expect(searches).toHaveLength(2);
    expect(result.error).toBe('all_suppliers_failed');
    expect(result.output['status']).not.toBe('nothing_found');
  });
});

describe('the nearest dates of a hotel', () => {
  it('looks a month after and a month before, from tomorrow, and not at a window under three days', () => {
    const soon = { from: addDays(TODAY, 3), to: addDays(TODAY, 5) };

    // Before: tomorrow and the day after only — under three days, not asked.
    expect(nearWindows(soon, TODAY)).toEqual([{ from: addDays(TODAY, 6), to: addDays(TODAY, 36) }]);
    expect(nearWindows({ from: addDays(TODAY, 4), to: addDays(TODAY, 4) }, TODAY)).toEqual([
      { from: addDays(TODAY, 5), to: addDays(TODAY, 35) },
      { from: addDays(TODAY, 1), to: addDays(TODAY, 3) },
    ]);
  });
});

describe('find_hotel_tours of a country of the rule of the departure (stage 10, part 110)', () => {
  const RULE = { 'search.countryDepartures': { departures: 'ОАЭ: Алматы' } };
  const citiesOf = (searches: { query: SearchQuery }[]) => [
    ...new Set(searches.map((one) => one.query.departure)),
  ];

  it('searches the hotel from the city of the rule of its country when the customer named none, and says so', async () => {
    const { tools, searches } = world([WYNDHAM], 'found', '', RULE);

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'found', departure_by_rule: 'Алматы' });
    expect(citiesOf(searches)).toEqual(['Алматы']);
  });

  it('searches from the city the customer named, without a word of the rule', async () => {
    const { tools, searches } = world([WYNDHAM], 'found', '', RULE);

    const result = await ask(tools, { departure: 'Бишкек' });

    expect(result.output['status']).toBe('found');
    expect(result.output).not.toHaveProperty('departure_by_rule');
    expect(citiesOf(searches)).toEqual(['Бишкек']);
  });
});
