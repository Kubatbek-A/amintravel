import {
  type FlightLeg,
  SETTINGS,
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  type FlightsOffer,
  LIST_FLIGHTS_WAIT_MS,
  type ListFacts,
  type ListFlights,
  type OfferContents,
} from '../search/offer-contents.js';
import type { AiSearchResults } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The days of rest the flights of a list take and the other cities that sell its direction (stage
 * 10, part 6: the agency's corrections 1 and 2): what search_tours tells the model of them.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';

const summaryOf = (at: number, hotel: string, price: number): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${at + 1}`,
  supplier: 'kompas',
  hotel,
  resort: 'Санья',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2026-12-31',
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
const OFFERS = [
  summaryOf(0, 'Yalong Pearl Hotel', 1_266),
  summaryOf(1, 'Sanya Coral Bay Resort', 1_483),
  summaryOf(2, 'Haitang Garden Resort', 1_738),
];

/** An offer of the results as the current list holds it: the block tour 8801 of Hainan. */
const shownOf = (offer: OfferSummary, at: number): ShownOffer => ({
  id: offer.id,
  searchId: SEARCH_ID,
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: { departureId: '912', tourKey: '8801' },
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '113',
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
  priceKgs: offer.priceKgs,
  fxRate: offer.kgsRate,
  hotelAvailability: offer.hotelAvailability,
  flightThere: offer.flightThere,
  flightBack: offer.flightBack,
  instantConfirmation: offer.instantConfirmation,
  raw: {
    tour: 'CN: Хайнань из Бишкека (BLOCK)',
    departureTimes: ['17:35'],
    checkOut: '2027-01-07',
  },
  hotelKey: null,
  createdAt: new Date('2026-10-14T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

const resultsOf = (requests: number, cached = false): SearchResults => ({
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests,
      offers: 3,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    },
  ],
  total: 3,
  offers: OFFERS,
});

const leg = (date: string, departs: string, lands: string): FlightLeg => ({
  date,
  number: 'EV 3301',
  airline: 'Eval Air',
  aircraft: null,
  departure: { town: null, airport: null, code: null, terminal: null, time: departs },
  arrival: { town: null, airport: null, code: null, terminal: null, time: lands },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});
/** The flights of the first two offers: a landing at 23:55, the flight back at 08:00. */
const LATE: ListFlights = {
  offerIds: [OFFERS[0]!.id, OFFERS[1]!.id],
  flights: {
    there: [leg('2026-12-31', '17:35', '23:55')],
    back: [leg('2027-01-07', '08:00', '13:10')],
  },
  checkIn: '2026-12-31',
  checkOut: '2027-01-07',
};
const DAY: ListFlights = {
  ...LATE,
  flights: {
    there: [leg('2026-12-31', '07:40', '14:30')],
    back: [leg('2027-01-07', '15:30', '19:20')],
  },
};

/** The tools over the results; the flights of the list and the cities of the catalog as given. */
function toolsWith(
  results: SearchResults,
  flights: ListFlights | undefined,
  departuresTo?: string[],
  shown: (offer: OfferSummary, at: number) => ShownOffer = shownOf,
) {
  const asked: { ids: string[]; waitMs: number; ask: boolean }[] = [];
  const searched: SearchQuery[] = [];
  const contents: Pick<OfferContents, 'forOffer' | 'listFlights'> = {
    forOffer: unused,
    listFlights: (offers: readonly FlightsOffer[], waitMs, options) => {
      asked.push({ ids: offers.map((offer) => offer.id), waitMs, ask: options.ask });
      return Promise.resolve(flights);
    },
  };
  let numbered = false;
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return Promise.resolve(results);
      },
      ...(departuresTo === undefined ? {} : { departuresTo: () => Promise.resolve(departuresTo) }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve(numbered ? OFFERS.map((one, at) => shown(one, at)) : []),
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
    undefined,
    contents,
  );
  return { tools, asked, searched };
}

const HAINAN = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-31',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});

describe('the city of the arrival and the hotel on request (stage 10, part 17)', () => {
  /**
   * Hotels of Abu Dhabi: №1 on request, on a tour named for Abu Dhabi whose flights land in
   * Sharjah; №2 on a tour to Sharjah of no flights known; №3 in Sharjah itself.
   */
  const emirates = (offer: OfferSummary, at: number): ShownOffer => {
    const one = shownOf(offer, at);
    return {
      ...one,
      resortName: at === 2 ? 'Sharjah' : 'Abu Dhabi',
      hotelAvailability: at === 0 ? 'request' : 'yes',
      raw: {
        ...one.raw,
        tour:
          at === 0 ? 'AE: Абу-Даби из Бишкека (GDS: Etihad)' : 'AE: Шарджа из Бишкека (Air Arabia)',
      },
    };
  };
  const TO_SHARJAH: ListFlights = {
    ...DAY,
    offerIds: [OFFERS[0]!.id],
    flights: {
      there: [
        {
          ...leg('2026-12-31', '07:40', '14:30'),
          arrival: { town: 'Шарджа', airport: null, code: 'SHJ', terminal: null, time: '14:30' },
        },
      ],
      back: DAY.flights.back,
    },
  };
  const ARRIVAL = 'прилёт в Шарджу';

  it('tells the model where a tour lands away from its hotel, by its flights, else by its tour, and the hotel on request', async () => {
    const { tools, asked } = toolsWith(resultsOf(2), TO_SHARJAH, undefined, emirates);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    // The one request of the flights of the list, as before.
    expect(asked).toHaveLength(1);
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['arrival'] ?? null)).toEqual([ARRIVAL, ARRIVAL, null]);
    // Stage 10, part 47: the rooms of the hotel apart from the seats of the flights.
    expect(offers.map((offer) => offer['hotel_places'])).toEqual([
      'отель под запрос - менеджер подтвердит',
      'есть',
      'есть',
    ]);
    expect(offers.some((offer) => 'availability' in offer)).toBe(false);
    const text = result.list!.text;
    expect(text.match(/✈️ прилёт в Шарджу/gu)).toHaveLength(2);
    expect(text.match(/🏨 отель под запрос - менеджер подтвердит/gu)).toHaveLength(1);
    // №3 lands in its own city: the transfer of the head stays.
    // Stage 10, part 32a: no transfer told without the supplier's package.
    expect(text).not.toMatch(/групповой трансфер аэропорт/u);
  });

  it('tells nothing of an arrival in the city of the hotel or out of the list', async () => {
    const result = await toolsWith(resultsOf(2), DAY).tools.call('search_tours', HAINAN, CONTEXT);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.some((offer) => 'arrival' in offer)).toBe(false);
    expect(result.list!.text).not.toContain('прилёт в');
    expect(result.list!.text).not.toContain('🏨');
  });
});

describe('the days of rest the flights of a list take (stage 10, part 6)', () => {
  it('tells the model one line of them and marks the offers of that tour, asking the flights of the list once', async () => {
    const { tools, asked } = toolsWith(resultsOf(2), LATE);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(asked).toEqual([
      { ids: OFFERS.map((offer) => offer.id), waitMs: LIST_FLIGHTS_WAIT_MS, ask: true },
    ]);
    expect(result.output['lost_days']).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['lost_days'] ?? null)).toEqual([true, true, null]);
    expect(result.list).toBeDefined();
  });

  it('tells nothing when the flights take no day, or are not known', async () => {
    for (const flights of [DAY, undefined]) {
      const result = await toolsWith(resultsOf(2), flights).tools.call(
        'search_tours',
        HAINAN,
        CONTEXT,
      );
      expect(result.output).not.toHaveProperty('lost_days');
      const offers = result.output['offers'] as Record<string, unknown>[];
      expect(offers.some((offer) => 'lost_days' in offer)).toBe(false);
    }
  });

  it('asks no supplier when the search spent every request of its limit; a search of the cache asks', async () => {
    const limit = SETTINGS['search.maxRequestsPerSearch'].default;
    const spent = toolsWith(resultsOf(limit), LATE);
    const cached = toolsWith(resultsOf(limit, true), LATE);

    await spent.tools.call('search_tours', HAINAN, CONTEXT);
    await cached.tools.call('search_tours', HAINAN, CONTEXT);

    expect(spent.asked.map((one) => one.ask)).toEqual([false]);
    expect(cached.asked.map((one) => one.ask)).toEqual([true]);
  });
});

describe('the lines of the flights under a variant (stage 10, part 93)', () => {
  it('writes the landing back in another city and the days lost under the offers of the tour, and tells the model', async () => {
    const town = (code: string) => ({ town: null, airport: null, code, terminal: null });
    const almaty: ListFlights = {
      ...LATE,
      flights: {
        there: [{ ...LATE.flights.there![0]!, departure: { ...town('FRU'), time: '17:35' } }],
        back: [{ ...LATE.flights.back![0]!, arrival: { ...town('ALA'), time: '13:10' } }],
      },
    };
    const result = await toolsWith(resultsOf(2), almaty).tools.call(
      'search_tours',
      JSON.stringify({ ...JSON.parse(HAINAN), departure: 'Бишкек' }),
      CONTEXT,
    );
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['flight_notes'] ?? null)).toEqual([
      [
        'обратно прилёт в Алматы',
        'прилёт в 23:55 - первый день уходит на дорогу',
        'обратный вылет в 08:00 - последний день уходит на дорогу',
      ],
      [
        'обратно прилёт в Алматы',
        'прилёт в 23:55 - первый день уходит на дорогу',
        'обратный вылет в 08:00 - последний день уходит на дорогу',
      ],
      null,
    ]);
    const text = result.list!.text;
    expect(text.match(/✈️ обратно прилёт в Алматы/gu)).toHaveLength(2);
    expect(text.match(/⏰ прилёт в 23:55 - первый день уходит на дорогу/gu)).toHaveLength(2);
  });

  it('writes nothing of the flights of the day of the customer’s city', async () => {
    const result = await toolsWith(resultsOf(2), DAY).tools.call('search_tours', HAINAN, CONTEXT);
    expect(result.list!.text).not.toMatch(/⏰|обратно прилёт/u);
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.some((offer) => 'flight_notes' in offer)).toBe(false);
  });
});

describe('the other cities that sell the direction (stage 10, part 6)', () => {
  it('names the cities of the setting the catalog sells it from, and searches none of them', async () => {
    const { tools, searched } = toolsWith(resultsOf(2), undefined, ['Бишкек', 'Алматы', 'Ош']);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['other_departures']).toEqual(['Алматы']);
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек']);
  });

  it('names none when no other city of the setting sells it, or there is no catalog', async () => {
    const only = await toolsWith(resultsOf(2), undefined, ['Бишкек', 'Ош']).tools.call(
      'search_tours',
      HAINAN,
      CONTEXT,
    );
    const none = await toolsWith(resultsOf(2), undefined).tools.call(
      'search_tours',
      HAINAN,
      CONTEXT,
    );

    expect(only.output).not.toHaveProperty('other_departures');
    expect(none.output).not.toHaveProperty('other_departures');
  });

  it('names them too when nothing was found from the city of the customer', async () => {
    const { tools } = toolsWith({ ...resultsOf(2), total: 0, offers: [] }, undefined, [
      'Бишкек',
      'Алматы',
    ]);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['other_departures']).toEqual(['Алматы']);
  });

  it('tells the model when to say them in the rules and in the description of search_tours', () => {
    const { tools } = toolsWith(resultsOf(2), undefined);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain('other_departures — направление продаётся и из этих городов');
    expect(description).toContain('lost_days — время рейсов тура съедает дни отдыха');
    expect(AI_RULES).toContain(
      '- Время рейсов: lost_days в ответе search_tours, choose_offers или get_offer_details',
    );
    expect(AI_RULES).toContain(
      'Другой город вылета (other_departures) сам первым не предлагай: не «Посмотреть вылет из Алматы?» в одном сообщении с предупреждением.',
    );
    expect(AI_RULES).toContain(
      'не переспрашивай: сразу вызови search_tours с этим departure и первой строкой скажи, что это вылет из другого города',
    );
    expect(description).toContain('поиск оттуда — те же country и destination, что в этом поиске');
    // Stage 10, part 94: the list from the city of the setting goes by itself.
    expect(AI_RULES).toContain(
      'из его города на эти даты ничего нет, а из другого есть — код сам показывает список оттуда (departure_changed)',
    );
    expect(AI_RULES).toContain('(no_route — как сказано в его message)');
    expect(AI_RULES).not.toContain('other_departures, departures_with_route');
  });
});

describe('the airline and the head of the list (stage 10, part 24: the agency’s tasks 8 and 3)', () => {
  it('takes the airline of the flights read for the tour that names none: under its offers, and for the model', async () => {
    const { tools } = toolsWith(resultsOf(2), LATE);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    // The flights are of the tour of №1 and №2 (LATE): №3 has no airline known.
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['airline'])).toEqual(['Eval Air', 'Eval Air', null]);
    const lines = result.list!.text.split('\n');
    // Stage 10, part 32a: no airline of all — no line in the head.
    expect(lines).not.toContain('✈️ авиаперелёт');
    expect(lines.filter((line) => line === '✈️ Eval Air')).toHaveLength(2);
  });

  it('heads a list of Dubai by the customer’s place when the direction found is in Latin — the arrival in Sharjah under each hotel, the airline of «(Air Arabia)» in the head', async () => {
    const dubai = (offer: OfferSummary, at: number): ShownOffer => {
      const one = shownOf(offer, at);
      return {
        ...one,
        resortName: 'Jumeirah',
        raw: { ...one.raw, tour: 'AE: Шарджа из Бишкека (Air Arabia)' },
      };
    };
    const found: AiSearchResults = { ...resultsOf(2), direction: 'Dubai Region' };
    const { tools } = toolsWith(found, undefined, undefined, dubai);

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...JSON.parse(HAINAN), country: 'ОАЭ', destination: 'Дубай' }),
      CONTEXT,
    );

    const text = result.list!.text;
    expect(text.split('\n')[1]).toBe('Дубай из Бишкека');
    // Stage 10, part 32a: the airline of the list in its head, alone.
    expect(text.split('\n')).toContain('✈️ Air Arabia');
    expect(text.match(/^✈️ прилёт в Шарджу$/gmu)).toHaveLength(3);
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      airline: 'Air Arabia',
      arrival: 'прилёт в Шарджу',
    });
  });
});

describe('the flights of every group and what each variant includes (stage 10, part 32a)', () => {
  /** №1 and №2 — Crystal Bay's «Almaty Phuket Regular» (tour 271); №3 — Kompas's «а/к Air Astana GDS». */
  const phuket = (offer: OfferSummary, at: number): ShownOffer => {
    const one = shownOf(offer, at);
    return {
      ...one,
      request: { departureId: '9', tourKey: at < 2 ? '271' : '8534' },
      raw: {
        ...one.raw,
        tour:
          at < 2
            ? 'Almaty Phuket Regular'
            : 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
      },
    };
  };
  const REGULAR: ListFlights = {
    ...LATE,
    flights: {
      there: [{ ...leg('2026-12-31', '00:30', '09:30'), number: 'KC 563', airline: 'AIR ASTANA' }],
      back: null,
    },
  };
  const line = (kind: 'flight' | 'hotel' | 'transfer' | 'insurance' | 'fee', name: string) => ({
    kind,
    name,
    dateFrom: null,
    dateTo: null,
    url: null,
    stopped: false,
  });
  const CRYSTAL_BAY = [
    line('flight', 'GDS TUDA'),
    line('hotel', 'X'),
    line('flight', 'GDS OBRATNO'),
  ];
  const KOMPAS = [
    line('flight', 'Алматы -> Пхукет'),
    line('transfer', 'Трансфер: Th: Group: A/P Phuket - Hotel'),
    line('hotel', 'X'),
    line('insurance', 'Таиланд, Thailand Халык - OCT'),
    line('fee', 'Туркод'),
  ];

  /** The tools whose contents read `facts` of a list; the offers listed as `shownAs` gives them. */
  function factsTools(
    facts: ListFacts,
    shownAs: (offer: OfferSummary, at: number) => ShownOffer = phuket,
  ) {
    const asked: { ids: string[]; waitMs: number; ask: boolean }[] = [];
    const contents: Pick<OfferContents, 'forOffer' | 'listFacts'> = {
      forOffer: unused,
      listFacts: (offers, waitMs, options) => {
        asked.push({ ids: offers.map((offer) => offer.id), waitMs, ask: options.ask });
        return Promise.resolve(facts);
      },
    };
    let numbered = false;
    const tools = new AiTools(
      { search: () => Promise.resolve(resultsOf(1)) },
      { options: unused },
      {
        number: (_id, ids) => {
          numbered = true;
          return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
        },
        find: unused,
        current: () => Promise.resolve(numbered ? OFFERS.map((one, at) => shownAs(one, at)) : []),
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
      undefined,
      contents,
    );
    return { tools, asked };
  }

  it('reads the flights of every group and the package of every variant before the list, and tells the model', async () => {
    const { tools, asked } = factsTools({
      groups: [REGULAR],
      items: new Map([
        [OFFERS[0]!.id, CRYSTAL_BAY],
        [OFFERS[1]!.id, CRYSTAL_BAY],
        [OFFERS[2]!.id, KOMPAS],
      ]),
    });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(asked).toEqual([
      { ids: OFFERS.map((offer) => offer.id), waitMs: LIST_FLIGHTS_WAIT_MS, ask: true },
    ]);
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['airline'], one['flight_airlines'], one['includes']])).toEqual([
      ['Air Astana', ['Air Astana'], ['перелёт', 'проживание']],
      ['Air Astana', ['Air Astana'], ['перелёт', 'проживание']],
      ['Air Astana', undefined, ['перелёт', 'групповой трансфер', 'страховка', 'проживание']],
    ]);
    expect(offers[0]).toMatchObject({ tour: 'Almaty Phuket Regular', regular_flight: true });
    // The time of the supplier's stand-in flight is not told to the model (stage 10, part 32).
    expect(offers[0]).not.toHaveProperty('departure_time');
    const lines = result.list!.text.split('\n');
    // Stage 10, part 47: «Regular» and «GDS» — scheduled flights all.
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Air Astana, регулярный рейс']);
    // Stage 10, part 65: what each includes — to the model only, no «✅ входит» under a hotel.
    expect(lines.some((one) => one.startsWith('✅'))).toBe(false);
    // A scheduled flight: no time of the supplier's stand-in.
    expect(lines.some((one) => one.startsWith('🕐'))).toBe(false);
  });

  it('lists without a line of what is included when nothing was read, and the model knows it is not known', async () => {
    const { tools } = factsTools({ groups: [], items: new Map() });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['includes'])).toEqual([null, null, null]);
    expect(offers.map((one) => one['airline'])).toEqual([null, null, 'Air Astana']);
    expect(result.list!.text).not.toMatch(/✅|В стоимость входит/u);
  });

  it('names the airline of the flights of a charter whose tour names another: one name in the list and for the model (stage 10, part 34c)', async () => {
    // The dialogue of 26.11: the tour «BLOCK: Scat», the flights VSV of Sunday Airlines.
    const scat = (offer: OfferSummary, at: number): ShownOffer => {
      const one = shownOf(offer, at);
      return { ...one, raw: { ...one.raw, tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' } };
    };
    const sunday: ListFlights = {
      ...DAY,
      offerIds: OFFERS.map((offer) => offer.id),
      flights: {
        there: [{ ...DAY.flights.there![0]!, number: 'VSV 5316', airline: 'SUNDAY AIRLINES' }],
        back: [{ ...DAY.flights.back![0]!, number: 'VSV 5325', airline: 'SUNDAY AIRLINES' }],
      },
    };
    const { tools } = factsTools({ groups: [sunday], items: new Map() }, scat);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['airline'])).toEqual([
      'Sunday Airlines',
      'Sunday Airlines',
      'Sunday Airlines',
    ]);
    const lines = result.list!.text.split('\n');
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Sunday Airlines, чартер']);
    expect(result.list!.text).not.toMatch(/Scat/u);
  });
});
