import {
  type OfferSummary,
  type SearchQuery,
  type SearchResponse,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults, SearchOptions } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import { currentPlaced, findPlaced, placeOffers, type ShownOffer } from './conversation-offers.js';

/*
 * A new search on a new condition (stage 10, part 34c — the dialogue of 26.11, Phu Quoc from Almaty:
 * «А виндхам гарден есть?» after Air Astana was answered by №1 of another flight; «эйр астаной
 * подборку отправьте» — «в прошлой подборке были №4 и №5»): find_hotel_tours takes the airline,
 * tells the hotel only of another flight and the near dates of the one asked; a list of the
 * variants shown before says so.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const TODAY = dateIn(SEARCH_TIME_ZONE, new Date());
const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const SCAT = 'VN: Фукуок из Алматы (BLOCK: Scat)';
const AIR_ASTANA = 'VN: Фукуок из Алматы (BLOCK: Air Astana)';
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

const GARDEN: HotelCandidate = {
  key: `${KOMPAS}:7101`,
  name: 'Wyndham Garden Grandworld Phu Quoc',
  stars: '5*',
  resort: 'Фукуок',
  country: 'Вьетнам',
  at: [{ supplierId: KOMPAS, hotelExternalId: '7101' }],
  exact: true,
};

let made = 0;
/** An offer of the hotel on `checkIn` at `price` on `tour`, of the search `searchId`. */
const offerOn = (searchId: string, checkIn: string, price: number, tour: string): StoredOffer => {
  made += 1;
  return {
    id: `019244c8-9f2e-7f1a-8a5b-${String(made).padStart(12, '0')}`,
    searchId,
    rank: made,
    supplierId: KOMPAS,
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: '7101',
    hotelName: GARDEN.name,
    resortExternalId: '90',
    resortName: 'Фукуок',
    stars: 5,
    category: '5*',
    room: 'Deluxe',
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
    raw: { tour },
    hotelKey: null,
    createdAt: new Date(),
  };
};

/** What the hotel has: of the flight asked on the customer's dates, of any on them, of the flight near. */
interface HotelSupply {
  flightOnDates: boolean;
  otherOnDates: boolean;
  flightNear: boolean;
}

/** The tools over a finder of Wyndham Garden and a search of it as `supply` says; the searches asked. */
function hotelWorld(supply: HotelSupply) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  const offers = new Map<string, StoredOffer>();
  const shown: (StoredOffer & { number: number; shownAt: Date })[] = [];
  let showings = 0;
  const placed = (): ShownOffer[] => placeOffers(shown);
  const search = {
    search: (query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> => {
      searches.push({ query, options });
      const searchId = `search-${searches.length}`;
      const windows = options.hotel?.windows;
      const flight = options.airline !== undefined || options.charterOnly === true;
      const rows =
        windows !== undefined
          ? supply.flightNear && flight
            ? [
                offerOn(searchId, windows[0]!.from, 2_710, AIR_ASTANA),
                offerOn(searchId, addDays(windows[0]!.from, 7), 2_650, AIR_ASTANA),
              ]
            : []
          : flight
            ? supply.flightOnDates
              ? [offerOn(searchId, query.checkIn.from, 2_890, AIR_ASTANA)]
              : []
            : supply.otherOnDates
              ? [offerOn(searchId, query.checkIn.from, 2_569, SCAT)]
              : [];
      for (const row of rows) offers.set(row.id, row);
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: new Date().toISOString(),
        suppliers: [{ ...STATUS, offers: rows.length }],
        total: rows.length,
        offers: rows.map((row) => toOfferSummary(row, null, null)),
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
    { find: () => Promise.resolve([GARDEN]) },
  );
  return { tools, searches };
}

const CHECK_IN = { from: addDays(TODAY, 44), to: addDays(TODAY, 44) };
const askHotel = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
    'find_hotel_tours',
    JSON.stringify({
      hotel: 'Wyndham Garden',
      country: 'Вьетнам',
      resort: null,
      departure: 'Алматы',
      check_in_from: CHECK_IN.from,
      check_in_to: CHECK_IN.to,
      nights_from: 7,
      nights_to: 7,
      adults: 2,
      children_ages: [],
      ...extra,
    }),
    CONTEXT,
  );
const kindOf = (one: { options: SearchOptions }) => [
  one.options.hotel?.windows === undefined ? 'dates' : 'near',
  one.options.airline ?? null,
];

describe('find_hotel_tours with the airline asked (stage 10, part 34c)', () => {
  it('searches the hotel of that airline and tells its price: the airline of each offer as the list has it', async () => {
    const { tools, searches } = hotelWorld({
      flightOnDates: true,
      otherOnDates: true,
      flightNear: true,
    });

    const result = await askHotel(tools, { airline: 'Air Astana', charter_only: null });

    expect(searches.map(kindOf)).toEqual([['dates', 'Air Astana']]);
    expect(searches[0]!.options).toMatchObject({ forAi: true, hotel: { key: GARDEN.key } });
    expect(result.output).toMatchObject({
      status: 'found',
      flight_asked: 'Air Astana',
      customer_gets_list: true,
    });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['price'], one['airline']])).toEqual([
      [formatMoney(2_890, 'USD'), 'Air Astana'],
    ]);
  });

  it('tells the hotel only of another airline on the dates: its list, and the near dates of the airline asked', async () => {
    const { tools, searches } = hotelWorld({
      flightOnDates: false,
      otherOnDates: true,
      flightNear: true,
    });

    const result = await askHotel(tools, { airline: 'Air Astana', charter_only: null });

    // The customer's dates of the airline, then at once its near dates and the dates of any flight.
    expect(searches.map(kindOf)).toEqual([
      ['dates', 'Air Astana'],
      ['near', 'Air Astana'],
      ['dates', null],
    ]);
    expect(result.output).toMatchObject({
      status: 'found_other_flight',
      flight_asked: 'Air Astana',
      customer_gets_list: true,
      flight_dates: [
        {
          check_in: addDays(CHECK_IN.from, 1),
          nights: 7,
          return_date: addDays(CHECK_IN.from, 8),
          price_from: formatMoney(2_710, 'USD'),
        },
        {
          check_in: addDays(CHECK_IN.from, 8),
          nights: 7,
          return_date: addDays(CHECK_IN.from, 15),
          price_from: formatMoney(2_650, 'USD'),
        },
      ],
    });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['check_in'], one['airline']])).toEqual([
      [CHECK_IN.from, 'Scat'],
    ]);
    expect(String(result.output['message'])).toContain('только с');
    expect(String(result.output['message'])).toContain('search_tours с airline');
    expect(result.list).toMatchObject({ kind: 'hotel_dates', count: 1 });
  });

  it('lists the near dates of the airline asked when the hotel has none on the dates at all', async () => {
    const { tools } = hotelWorld({ flightOnDates: false, otherOnDates: false, flightNear: true });

    const result = await askHotel(tools, { airline: 'эйр астана', charter_only: null });

    expect(result.output).toMatchObject({
      status: 'found_other_dates',
      flight_asked: 'Air Astana',
      customer_gets_list: true,
    });
    expect(result.output['flight_dates']).toBeUndefined();
    expect(result.list).toMatchObject({ kind: 'hotel_dates', count: 2 });
  });

  it('says nothing of the hotel is near with the airline, and offers the other hotels of that airline', async () => {
    const { tools } = hotelWorld({ flightOnDates: false, otherOnDates: false, flightNear: false });

    const result = await askHotel(tools, { airline: 'Air Astana', charter_only: null });

    expect(result.output).toMatchObject({ status: 'nothing_found', flight_asked: 'Air Astana' });
    expect(String(result.output['message'])).toContain('search_tours с airline');
    expect(result.list).toBeUndefined();
  });

  it('reads an input of before without the flight: one search of the dates, nothing of a flight', async () => {
    const { tools, searches } = hotelWorld({
      flightOnDates: false,
      otherOnDates: true,
      flightNear: false,
    });

    const result = await askHotel(tools);

    expect(searches.map(kindOf)).toEqual([['dates', null]]);
    expect(searches[0]!.options).not.toHaveProperty('charterOnly');
    expect(result.output).toMatchObject({ status: 'found' });
    expect(result.output).not.toHaveProperty('flight_asked');
  });
});

/** The next year: the dates of the tests never pass. */
const Y = new Date().getFullYear() + 1;
const summary = (id: string, hotel: string, price: number): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c${id}`,
  supplier: 'kompas',
  hotel,
  resort: 'Фукуок',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: `${Y}-01-09`,
  nights: 7,
  adults: 2,
  childrenAges: [],
  price,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});
/** An offer as the conversation holds it: of the list `list`, at `index`. */
const shownAs = (offer: OfferSummary, list: number, index: number, tour: string): ShownOffer => ({
  id: offer.id,
  searchId: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${list}`,
  rank: index,
  supplierId: KOMPAS,
  supplierCode: 'kompas',
  externalOfferId: `0x${offer.id.slice(-4)}`,
  request: {},
  hotelExternalId: offer.hotel,
  hotelName: offer.hotel,
  resortExternalId: '90',
  resortName: offer.resort,
  stars: offer.stars,
  category: offer.category,
  room: offer.room,
  meal: offer.meal,
  checkIn: offer.checkIn,
  nights: offer.nights,
  adults: offer.adults,
  childrenAges: offer.childrenAges,
  price: offer.price,
  currency: offer.currency,
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour },
  hotelKey: null,
  createdAt: new Date('2026-11-26T05:36:00.000Z'),
  number: (list - 1) * 5 + index,
  list,
  index,
  current: true,
});

/** The first list of the dialogue: №1–3 on Scat, №4–5 on Air Astana. */
const FIRST = [
  summary('7a01', 'Wyndham Garden Grandworld Phu Quoc', 2_149),
  summary('7a02', 'Sol by Melia Phu Quoc', 2_310),
  summary('7a03', 'Seashells Phu Quoc', 2_480),
  summary('7a04', 'Novotel Phu Quoc Resort', 3_045),
  summary('7a05', 'Pullman Phu Quoc Beach Resort', 3_210),
];
const BEFORE = FIRST.map((offer, at) => shownAs(offer, 1, at + 1, at < 3 ? SCAT : AIR_ASTANA));

/** search_tours over a search finding `found`; the current list is BEFORE until it numbers. */
function listWorld(found: readonly OfferSummary[]) {
  let numbered = false;
  const results: AiSearchResults = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02',
    partial: false,
    cached: false,
    searchedAt: '2026-11-26T05:38:00.000Z',
    suppliers: [STATUS],
    total: found.length,
    offers: [...found],
  };
  return new AiTools(
    {
      search: () => Promise.resolve(results),
      departuresTo: () => Promise.resolve(['Алматы']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
      nearDates: () => Promise.resolve({ rows: [], requests: 1 }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 6])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered ? found.map((offer, at) => shownAs(offer, 2, at + 1, AIR_ASTANA)) : BEFORE,
        ),
    },
    settings,
    { create: unused },
    { active: unused },
  );
}
const PHU_QUOC = {
  departure: 'Алматы',
  country: 'Вьетнам',
  resorts: [],
  check_in_from: `${Y}-01-09`,
  check_in_to: `${Y}-01-09`,
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Фукуок',
  direction: null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
  charter_only: null,
  airline: 'Air Astana',
};

describe('a new list of the variants shown before (stage 10, part 34c)', () => {
  it('tells the model every variant was shown before, and the list goes with its new numbers', async () => {
    const again = [
      { ...FIRST[3]!, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01' },
      { ...FIRST[4]!, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b02' },
    ];

    const result = await listWorld(again).call('search_tours', JSON.stringify(PHU_QUOC), CONTEXT);

    expect(result.output).toMatchObject({ shown_before: true, customer_gets_list: true });
    expect(result.output).not.toHaveProperty('list_unchanged');
    expect(String(result.output['message'])).toContain('те же варианты');
    expect(result.list).toBeDefined();
  });

  it('tells nothing of it when a variant of the list is new', async () => {
    const mixed = [
      { ...FIRST[3]!, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01' },
      summary('7b03', 'Vinpearl Resort & Spa Phu Quoc', 2_381),
    ];

    const result = await listWorld(mixed).call('search_tours', JSON.stringify(PHU_QUOC), CONTEXT);

    expect(result.output).not.toHaveProperty('shown_before');
    expect(String(result.output['message'])).not.toContain('те же варианты');
  });
});
