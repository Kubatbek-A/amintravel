import {
  type SearchQuery,
  type SearchResponse,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { SearchOptions } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';

/*
 * The tool compare_departures (stage 10, part 35b — the task of 26.11: «Откуда дешевле будет,
 * Алматы или Бишкек» about Pullman Ocean View Sanya Bay, a company in two rooms; the bot searched the
 * other hotels of Almaty, said «Pullman в подборке нет» and sent a new list).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const DATE = addDays(dateIn(SEARCH_TIME_ZONE, new Date()), 60);
const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';

const PULLMAN: HotelCandidate = {
  key: `${KOMPAS}:9001`,
  name: 'Pullman Ocean View Sanya Bay Resort & Spa',
  stars: '5*',
  resort: 'Санья Бэй',
  country: 'Китай',
  at: [{ supplierId: KOMPAS, hotelExternalId: '9001' }],
  exact: true,
};

/** A row the supplier gives: of a city, a party, a room, a tour and a price; Pullman unless named. */
interface Row {
  departure: string;
  adults: number;
  childrenAges: number[];
  room: string;
  tour: string;
  price: number;
  hotel?: string;
  checkIn?: string;
  placement?: string;
}

let made = 0;
const offerOf = (searchId: string, row: Row): StoredOffer => {
  made += 1;
  const hotel = row.hotel ?? PULLMAN.name;
  return {
    id: `019244c8-9f2e-7f1a-8a5b-${String(made).padStart(12, '0')}`,
    searchId,
    rank: made,
    supplierId: KOMPAS,
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: hotel === PULLMAN.name ? '9001' : `h-${hotel}`,
    hotelName: hotel,
    resortExternalId: '50',
    resortName: 'Санья Бэй',
    stars: 5,
    category: '5*',
    room: row.room,
    meal: 'BB',
    checkIn: row.checkIn ?? DATE,
    nights: 7,
    adults: row.adults,
    childrenAges: row.childrenAges,
    price: row.price,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    raw: {
      tour: row.tour,
      ...(row.placement === undefined ? {} : { placement: row.placement }),
    },
    hotelKey: hotel === PULLMAN.name ? PULLMAN.key : `${KOMPAS}:h-${hotel}`,
    createdAt: new Date(),
  };
};

/**
 * The tools over a finder of Pullman and a search that gives the rows of the city and the party
 * asked (`notSold` — the cities the country is not sold from); the searches asked, the scopes the
 * offers are read in, and whether anything was numbered.
 */
function world(rows: readonly Row[], notSold: readonly string[] = []) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  /** The searches and the reads of their offers in the order they began (stage 10, part 49). */
  const events: string[] = [];
  const scopes: unknown[] = [];
  const stored = new Map<string, StoredOffer[]>();
  let numbered = 0;
  const settings = {
    get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
  } as never;
  const search = {
    search: (query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> => {
      searches.push({ query, options });
      events.push(`search ${query.departure}`);
      if (notSold.includes(query.departure)) {
        return Promise.resolve({
          kind: 'unknown',
          field: 'country',
          values: [query.country],
          options: [],
        });
      }
      const searchId = `search-${searches.length}`;
      const offers = rows
        .filter(
          (row) =>
            row.departure === query.departure &&
            row.adults === query.adults &&
            row.childrenAges.join(',') === query.childrenAges.join(','),
        )
        .map((row) => offerOf(searchId, row));
      stored.set(searchId, offers);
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
            outcome: 'ok',
            requests: 1,
            offers: offers.length,
            narrowed: false,
            error: null,
            busy: false,
            skipReason: null,
          },
        ],
        total: offers.length,
        offers: offers.map((offer) => toOfferSummary(offer, null, null)),
      });
    },
    searchOffers: (searchId: string, limit: number, scope?: unknown) => {
      scopes.push(scope);
      events.push(`offers ${searchId}`);
      return Promise.resolve((stored.get(searchId) ?? []).slice(0, limit));
    },
  };
  const tools = new AiTools(
    search,
    { options: unused },
    {
      number: () => {
        numbered += 1;
        return Promise.resolve(new Map());
      },
      find: unused,
      current: unused,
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
    { find: () => Promise.resolve([PULLMAN]) },
  );
  return { tools, searches, scopes, events, numbered: () => numbered };
}

const ask = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
    'compare_departures',
    JSON.stringify({
      hotel: 'Pullman Ocean View',
      country: null,
      resort: null,
      direction: null,
      departures: ['Алматы', 'Бишкек'],
      check_in_from: DATE,
      check_in_to: DATE,
      nights_from: 7,
      nights_to: 7,
      adults: 2,
      children_ages: [],
      rooms: null,
      stars: [],
      ...extra,
    }),
    CONTEXT,
  );

const ALMATY = 'CN: Санья из Алматы (BLOCK)';
const ALMATY_CURE = 'CN: Санья из Алматы + Лечение (BLOCK)';
const BISHKEK = 'CN: Санья из Бишкека';

describe('the tool compare_departures (stage 10, part 35b)', () => {
  it('gives the prices of the hotel of the same room from each city, the cheaper and by how much; no list, nothing numbered', async () => {
    const { tools, searches, events, numbered } = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Garden View Room',
        tour: ALMATY,
        price: 1000,
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Ocean View Room',
        tour: ALMATY,
        price: 900,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 1200,
      },
    ]);

    const result = await ask(tools);

    expect(searches.map((one) => one.query.departure)).toEqual(['Алматы', 'Бишкек']);
    // The cities at once (stage 10, part 49: 29 s on average, one after the other).
    expect(events).toEqual([
      'search Алматы',
      'search Бишкек',
      'offers search-1',
      'offers search-2',
    ]);
    for (const { query, options } of searches) {
      expect(query).toMatchObject({
        country: 'Китай',
        resorts: [],
        stars: [],
        meals: [],
        adults: 2,
      });
      expect(query.checkIn).toEqual({ from: DATE, to: DATE });
      // The search of search_tours, without the list of the AI: no study, no flights, no links.
      expect(options).toMatchObject({
        forAi: true,
        listless: true,
        hotel: { key: PULLMAN.key, at: PULLMAN.at },
      });
      expect(options.direction).toBeUndefined();
    }
    expect(result.output).toMatchObject({
      status: 'compared',
      hotel: { stars: '5*' },
      same_placement: true,
      departures: [
        {
          departure: 'Алматы',
          status: 'found',
          price: '1 000 USD',
          room: 'Garden View Room',
          meal: 'BB',
          check_in: DATE,
          nights: 7,
        },
        { departure: 'Бишкек', status: 'found', price: '1 200 USD', room: 'Garden View Room' },
      ],
      cheaper_departure: 'Алматы',
      difference: '200 USD',
    });
    expect((result.output['hotel'] as Record<string, unknown>)['name']).toContain('Pullman');
    expect(result.output['message']).toContain('Ответь одним сообщением');
    expect(result.output['message']).toContain('не пиши «в подборке нет»');
    expect(result.list).toBeUndefined();
    expect(result.output).not.toHaveProperty('customer_gets_list');
    expect(numbered()).toBe(0);
  });

  it('compares a company in two rooms as the task of 26.11: each party searched, the rooms of two tours put together and told so', async () => {
    const { tools, searches } = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [1],
        room: 'Garden View Room',
        tour: ALMATY,
        price: 2502.16,
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [8, 10],
        room: 'Garden View Room',
        tour: ALMATY_CURE,
        price: 4003.19,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [1],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 2863.56,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [8, 10],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 4444.89,
      },
    ]);

    const result = await ask(tools, {
      adults: 4,
      children_ages: [1, 8, 10],
      rooms: [
        { adults: 2, children_ages: [1] },
        { adults: 2, children_ages: [8, 10] },
      ],
    });

    // The cities at once, the rooms of each one after the other (stage 10, part 49).
    expect(searches.map((one) => [one.query.departure, one.query.childrenAges])).toEqual([
      ['Алматы', [1]],
      ['Бишкек', [1]],
      ['Алматы', [8, 10]],
      ['Бишкек', [8, 10]],
    ]);
    const [almaty, bishkek] = result.output['departures'] as Record<string, unknown>[];
    expect(almaty).toMatchObject({
      departure: 'Алматы',
      status: 'found',
      price: '6 505 USD',
      room: null,
      tours_differ: true,
    });
    expect(bishkek).toMatchObject({
      departure: 'Бишкек',
      status: 'found',
      price: '7 308 USD',
      room: null,
    });
    expect(bishkek).not.toHaveProperty('tours_differ');
    expect(almaty!['rooms']).toHaveLength(2);
    expect((almaty!['rooms'] as string[])[1]).toContain('Garden View Room, BB - 4 003 USD');
    expect(result.output).toMatchObject({
      same_placement: true,
      cheaper_departure: 'Алматы',
      difference: '803 USD',
    });
  });

  it('marks the rooms that differ, tells no cheaper city then; a city without tours and a city not selling it are said', async () => {
    const differ = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Ocean View Room',
        tour: ALMATY,
        price: 900,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 1200,
      },
    ]);
    const compared = await ask(differ.tools);
    expect(compared.output).toMatchObject({
      same_placement: false,
      departures: [
        { departure: 'Алматы', price: '900 USD', room: 'Ocean View Room' },
        { departure: 'Бишкек', price: '1 200 USD', room: 'Garden View Room' },
      ],
    });
    expect(compared.output).not.toHaveProperty('cheaper_departure');

    const some = world(
      [
        {
          departure: 'Бишкек',
          adults: 2,
          childrenAges: [],
          room: 'Garden View Room',
          tour: BISHKEK,
          price: 1200,
        },
      ],
      ['Ош'],
    );
    const result = await ask(some.tools, { departures: ['Алматы', 'Бишкек', 'Ош'] });
    expect(result.output['departures']).toEqual([
      { departure: 'Алматы', status: 'nothing_found' },
      expect.objectContaining({ departure: 'Бишкек', status: 'found', price: '1 200 USD' }),
      { departure: 'Ош', status: 'not_sold' },
    ]);
    expect(result.output).not.toHaveProperty('cheaper_departure');
  });

  it('compares the cheapest hotels of the search without a hotel: its country, direction and the agency’s stars, the price «от» of each city', async () => {
    const { tools, searches, scopes, events } = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: ALMATY,
        price: 1100,
        hotel: 'A',
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: ALMATY,
        price: 1000,
        hotel: 'B',
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: ALMATY,
        price: 1300,
        hotel: 'C',
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: BISHKEK,
        price: 1500,
        hotel: 'D',
      },
    ]);

    const result = await ask(tools, { hotel: null, country: 'Китай', direction: 'Санья бэй' });

    // The searches by days go one at a time in the process: a city after a city (review of part 49).
    expect(events).toEqual([
      'search Алматы',
      'offers search-1',
      'search Бишкек',
      'offers search-2',
    ]);

    for (const { query, options } of searches) {
      expect(query).toMatchObject({ country: 'Китай', stars: [4, 5] });
      expect(options).toMatchObject({ forAi: true, listless: true, direction: 'Санья бэй' });
      expect(options.hotel).toBeUndefined();
    }
    expect(scopes).toEqual([
      { direction: 'Санья бэй', destination: null },
      { direction: 'Санья бэй', destination: null },
    ]);
    expect(result.output).not.toHaveProperty('hotel');
    expect(result.output).not.toHaveProperty('same_placement');
    expect(result.output).toMatchObject({
      departures: [
        {
          departure: 'Алматы',
          status: 'found',
          price_from: '1 000 USD',
          hotels: [
            { hotel: 'B', price: '1 000 USD' },
            { hotel: 'A', price: '1 100 USD' },
          ],
        },
        { departure: 'Бишкек', price_from: '1 500 USD', hotels: [{ hotel: 'D' }] },
      ],
      cheaper_departure: 'Алматы',
      difference: '500 USD',
    });
  });

  it('compares a company in two rooms on the same date when the window has several', async () => {
    const LATER = addDays(DATE, 2);
    const two = { adults: 2, childrenAges: [], room: 'Superior' };
    const one = { adults: 1, childrenAges: [], room: 'Superior' };
    const { tools } = world([
      { ...two, departure: 'Алматы', tour: ALMATY, price: 1000 },
      { ...one, departure: 'Алматы', tour: ALMATY, price: 600 },
      { ...two, departure: 'Алматы', tour: ALMATY, price: 900, checkIn: LATER },
      { ...one, departure: 'Алматы', tour: ALMATY, price: 500, checkIn: LATER },
      { ...two, departure: 'Бишкек', tour: BISHKEK, price: 1100 },
      { ...one, departure: 'Бишкек', tour: BISHKEK, price: 700 },
    ]);
    const result = await ask(tools, {
      adults: 3,
      check_in_to: LATER,
      rooms: [
        { adults: 2, children_ages: [] },
        { adults: 1, children_ages: [] },
      ],
    });
    expect(result.output).toMatchObject({
      same_placement: true,
      departures: [
        { departure: 'Алматы', check_in: DATE, price: '1 600 USD' },
        { departure: 'Бишкек', check_in: DATE, price: '1 800 USD' },
      ],
      cheaper_departure: 'Алматы',
      difference: '200 USD',
    });
  });

  it('tells a city not answered when the time of the search is out between the rooms of one city', async () => {
    const now = vi.spyOn(Date, 'now');
    try {
      const { tools, searches } = world([
        {
          adults: 2,
          childrenAges: [],
          room: 'Superior',
          departure: 'Алматы',
          tour: ALMATY,
          price: 1000,
        },
        {
          adults: 1,
          childrenAges: [],
          room: 'Superior',
          departure: 'Алматы',
          tour: ALMATY,
          price: 600,
        },
      ]);
      let calls = 0;
      // The clock jumps past the limit right after the search began (stage 10, part 40: 300 s).
      now.mockImplementation(() => (calls++ < 1 ? 1_000_000 : 1_000_000 + 400_000));
      const result = await ask(tools, {
        departures: ['Алматы', 'Бишкек'],
        adults: 3,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 1, children_ages: [] },
        ],
      });
      // The first room of each city at once; the second room of a city is not searched: the limit
      // is checked between the rooms (stage 10, part 49: the cities begin together).
      expect(searches.map((one) => [one.query.departure, one.query.adults])).toEqual([
        ['Алматы', 2],
        ['Бишкек', 2],
      ]);
      // Bishkek has no tours of the first room: told so, not «not answered».
      expect(result.output).toMatchObject({
        departures: [
          { departure: 'Алматы', status: 'failed' },
          { departure: 'Бишкек', status: 'nothing_found' },
        ],
      });
    } finally {
      now.mockRestore();
    }
  });

  it('asks two different cities, and a hotel or a country; is the last tool', async () => {
    const { tools, searches } = world([]);
    expect((await ask(tools, { departures: ['Алматы', ' алматы '] })).output).toMatchObject({
      error: 'bad_request',
      field: 'departures',
    });
    expect((await ask(tools, { hotel: null })).output).toMatchObject({
      error: 'bad_request',
      field: 'country',
    });
    expect(searches).toHaveLength(0);
    // Stage 10, part 37a: note_for_manager after it; part 90: find_facts after that; part 97: the
    // three tools of the excursion tours last.
    // Stage 10, part 107: set_follow_up last.
    const definition = tools.definitions.at(-7)!;
    expect(definition.name).toBe('compare_departures');
    expect(definition.description).toContain('откуда дешевле');
    expect(definition.description).toContain('Список клиенту не отправляется');
  });

  it('compares only the rooms the party sleeps in (stage 10, part 92)', async () => {
    const own = '2+2(2-11,99)E-BED(2-11,99)NO E-BED';
    const party = { adults: 2, childrenAges: [5, 8] };
    const { tools } = world([
      {
        ...party,
        departure: 'Алматы',
        room: 'Standard',
        tour: ALMATY,
        price: 900,
        hotel: 'A',
        placement: '2+2(2-11,99) No EXB',
      },
      {
        ...party,
        departure: 'Алматы',
        room: 'Standard',
        tour: ALMATY,
        price: 1200,
        hotel: 'B',
        placement: own,
      },
      {
        ...party,
        departure: 'Бишкек',
        room: 'Standard',
        tour: BISHKEK,
        price: 1000,
        hotel: 'C',
        placement: own,
      },
    ]);

    const result = await ask(tools, {
      hotel: null,
      country: 'Китай',
      direction: 'Санья бэй',
      children_ages: [5, 8],
    });

    expect(result.output).toMatchObject({
      status: 'compared',
      departures: [
        { departure: 'Алматы', price_from: '1 200 USD', hotels: [{ hotel: 'B' }] },
        { departure: 'Бишкек' },
      ],
      cheaper_departure: 'Бишкек',
    });
  });
});
