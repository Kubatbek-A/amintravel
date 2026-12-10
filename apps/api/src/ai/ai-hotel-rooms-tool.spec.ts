import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { AiSearchResponse, SearchOptions } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { roomsOf } from './room-search.js';

/*
 * find_hotel_tours of a company in several rooms (stage 10, part 40 — the task of 30.11, point 2:
 * Wyndham Grand Phu Quoc for three adults and three children went as one room, «nothing found», and
 * the bot said the hotel was not on sale even on the nearest dates; for two it was, on 07.01).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const TODAY = dateIn(SEARCH_TIME_ZONE, new Date());
const CHECK_IN = addDays(TODAY, 40);
const CB = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

const WYNDHAM: HotelCandidate = {
  key: `${CB}:9001`,
  name: 'Wyndham Grand Phu Quoc',
  stars: '5*',
  resort: 'Фукуок',
  country: 'Вьетнам',
  at: [{ supplierId: CB, hotelExternalId: '9001' }],
  exact: true,
};

/** The price of a room by its party and date: the family of four, and the adult with a child. */
const PRICES: Record<string, number[]> = { '2': [3_000, 2_900], '1': [1_500, 1_450] };

/** What the search has of the hotel: on the customer's dates, on the nearest ones, or nothing. */
type Supply = 'dates' | 'near' | 'none';

function world(supply: Supply, soldFromBishkek = true, placement?: string) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  const bySearch = new Map<string, StoredOffer[]>();
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const offerOf = (searchId: string, query: SearchQuery, checkIn: string, price: number) => ({
    id: `${searchId}-${checkIn}`,
    searchId,
    rank: 1,
    supplierId: CB,
    supplierCode: 'crystalbay',
    externalOfferId: `0x${searchId}${checkIn}`,
    request: {},
    hotelExternalId: '9001',
    hotelName: 'Wyndham Grand Phu Quoc',
    resortExternalId: 'r',
    resortName: 'Фукуок',
    stars: 5,
    category: '5*',
    room: 'Deluxe',
    meal: 'BB',
    checkIn,
    nights: 7,
    adults: query.adults,
    childrenAges: [...query.childrenAges],
    price,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes' as const,
    flightThere: 'yes' as const,
    flightBack: 'yes' as const,
    instantConfirmation: null,
    raw: {
      tour: 'VN: Фукуок из Бишкека (BLOCK: SCAT)',
      ...(placement === undefined ? {} : { placement }),
    },
    hotelKey: null,
    createdAt: new Date(),
  });
  const search = (query: SearchQuery, options: SearchOptions = {}): Promise<AiSearchResponse> => {
    searches.push({ query, options });
    // Sold from Almaty only (stage 9, part 3).
    if (!soldFromBishkek && query.departure === 'Бишкек') {
      return Promise.resolve({
        kind: 'unknown',
        field: 'country',
        values: [query.country],
        options: ['Турция'],
      });
    }
    const searchId = `s${searches.length}`;
    const near = options.hotel?.windows !== undefined;
    const sold = (supply === 'dates' && !near) || (supply === 'near' && near);
    const prices = PRICES[String(query.adults)] ?? [];
    const from = near ? options.hotel!.windows![0]!.from : query.checkIn.from;
    const rows = sold
      ? prices.map((price, at) => offerOf(searchId, query, addDays(from, at * 3), price))
      : [];
    bySearch.set(searchId, rows);
    return Promise.resolve({
      kind: 'results',
      searchId,
      partial: false,
      cached: false,
      searchedAt: new Date().toISOString(),
      suppliers: [],
      total: rows.length,
      offers: rows.map((row) => toOfferSummary(row)),
    });
  };
  const tools = new AiTools(
    {
      search,
      departuresTo: () => Promise.resolve(['Алматы']),
      searchOffers: (searchId) => Promise.resolve(bySearch.get(searchId) ?? []),
      aiList: (_searchId, offers) => {
        listed = offers.map((offer, at) => ({ ...offer, id: `l${at + 1}`, rank: at + 1 }));
        return Promise.resolve(listed);
      },
    },
    { options: unused },
    {
      number: (_c, ids) => {
        numbered = ids;
        return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered.map((id, at): ShownOffer => {
            const offer = [...listed, ...[...bySearch.values()].flat()].find(
              (one) => one.id === id,
            )!;
            return { ...offer, number: at + 1, list: 1, index: at + 1, current: true };
          }),
        ),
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
    { find: () => Promise.resolve([WYNDHAM]) },
  );
  return { tools, searches, listed: () => listed };
}

const ROOMS = [
  { adults: 2, children_ages: [5, 7] },
  { adults: 1, children_ages: [9] },
];
const ask = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
    'find_hotel_tours',
    JSON.stringify({
      hotel: 'Wyndham Grand',
      country: 'Вьетнам',
      resort: null,
      departure: null,
      check_in_from: CHECK_IN,
      check_in_to: CHECK_IN,
      nights_from: 7,
      nights_to: 7,
      adults: 3,
      children_ages: [5, 7, 9],
      rooms: ROOMS,
      ...extra,
    }),
    CONTEXT,
  );

describe('find_hotel_tours of a company in several rooms (stage 10, part 40)', () => {
  it('searches the hotel for each room and lists its dates with every room, the price the sum', async () => {
    const { tools, searches, listed } = world('dates');

    const result = await ask(tools);

    expect(
      searches.map((one) => [one.query.adults, one.query.childrenAges, one.options.hotel?.key]),
    ).toEqual([
      [2, [5, 7], WYNDHAM.key],
      [1, [9], WYNDHAM.key],
    ]);
    expect(result.output).toMatchObject({ status: 'found', rooms: 2, found: 2 });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['offer'], one['check_in'], one['price']])).toEqual([
      ['№1', CHECK_IN, formatMoney(4_500, 'USD')],
      ['№2', addDays(CHECK_IN, 3), formatMoney(4_350, 'USD')],
    ]);
    expect(offers[0]!['rooms']).toEqual([
      {
        party: '2 взрослых, 2 ребёнка (5 и 7 лет)',
        room: 'Deluxe',
        meal: 'BB',
        price: formatMoney(3_000, 'USD'),
        // Stage 10, part 42: the placement of the room is not known — how the children sleep too.
        child_bed: 'unknown',
      },

      {
        party: '1 взрослый, 1 ребёнок (9 лет)',
        room: 'Deluxe',
        meal: 'BB',
        price: formatMoney(1_500, 'USD'),
      },
    ]);
    const text = result.list!.text;
    expect(result.list?.kind).toBe('hotel_dates');
    expect(text).toContain(`Всего за 2 номера: ${formatMoney(4_500, 'USD')}`);
    expect(text).toContain(
      `🛏 2 взрослых, 2 ребёнка (5 и 7 лет): Deluxe, BB - ${formatMoney(3_000, 'USD')}`,
    );
    expect(text).toContain(
      `🛏 1 взрослый, 1 ребёнок (9 лет): Deluxe, BB - ${formatMoney(1_500, 'USD')}`,
    );
    // The offer a lead is made of keeps its rooms (create_lead, as of search_tours).
    expect(roomsOf(listed()[0]!.raw)?.map((part) => part.adults)).toEqual([2, 1]);
  });

  it('looks at the nearest dates of every room when there is none on the customer’s', async () => {
    const { tools, searches } = world('near');

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'found_other_dates', rooms: 2 });
    expect(searches.filter((one) => one.options.hotel?.windows !== undefined)).toHaveLength(2);
  });

  it('says there are no such rooms, not that the hotel is not sold', async () => {
    const { tools } = world('none');

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'nothing_found', rooms: 2 });
    expect(String(result.output['message'])).toMatch(/номер/u);
    expect(result.list).toBeUndefined();
  });

  it('puts no room together of one the party does not sleep in (stage 10, part 92)', async () => {
    const { tools } = world('dates', true, '2+2(2-11,99) No EXB');

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'nothing_found', rooms: 2 });
    expect(result.list).toBeUndefined();
  });

  it('tells a party of four and more found nowhere in one room so, and offers the rooms', async () => {
    const big = await ask(world('none').tools, { rooms: null, one_room: true });
    const pair = await ask(world('none').tools, { rooms: null, adults: 2, children_ages: [] });

    expect(big.output).toMatchObject({ status: 'nothing_found', party_in_one_room: 6 });
    expect(String(big.output['message'])).toContain('в одном номере');
    expect(String(big.output['message'])).toContain('rooms');
    expect(pair.output).not.toHaveProperty('party_in_one_room');
    expect(String(pair.output['message'])).toMatch(/нет в продаже/u);
  });

  it('refuses rooms that are not the party, and a party over a room without rooms', async () => {
    const wrong = await ask(world('dates').tools, {
      rooms: [
        { adults: 2, children_ages: [] },
        { adults: 2, children_ages: [] },
      ],
    });
    const over = await ask(world('dates').tools, {
      rooms: null,
      adults: 10,
      children_ages: [],
      one_room: true,
    });

    expect(wrong.error).toMatch(/rooms/u);
    expect(over.error).toMatch(/rooms/u);
  });

  it('searches both rooms from the city of the setting when the country is not sold from the customer’s', async () => {
    const { tools, searches } = world('dates', false);

    const result = await ask(tools, { departure: 'Бишкек' });

    const sold = searches.filter((one) => one.query.departure === 'Алматы');
    expect(sold.map((one) => one.query.adults)).toEqual([2, 1]);
    expect(result.output).toMatchObject({
      status: 'found',
      rooms: 2,
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.output['departure_note']).toEqual(expect.any(String));
  });
});
