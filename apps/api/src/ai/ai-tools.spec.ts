import {
  SETTINGS,
  type OfferSummary,
  type SearchOptionsResponse,
  type SearchQuery,
  type SearchResponse,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import { NO_FACTS } from '../hotels/hotel-facts.js';
import type { AiDirection, AiSearchResults } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The tools with the catalog's lists given by the test: nothing else is asked. */
const toolsWith = (options: SearchOptionsResponse) =>
  new AiTools(
    { search: unused },
    { options: () => Promise.resolve(options) },
    { number: unused, find: unused, current: unused },
    settings,
    { create: unused },
    { active: unused },
  );

/** An offer of the results in dollars, without a som rate. */
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Red Castle Hotel',
  resort: 'Шарджа',
  stars: 4,
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'RO',
  checkIn: '2026-11-03',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1524.2,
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

/** An offer of the results as the conversation's current list holds it, at the place `at` + 1. */
const shownOf = (offer: OfferSummary, at: number): ShownOffer => ({
  id: offer.id,
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: {},
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '121',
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
  raw: { tour: 'AE: Шарджа из Бишкека (GDS: Flydubai)', placement: '2ADL' },
  hotelKey: null,
  createdAt: new Date('2026-10-14T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

/** Every search the tools asked for: its request and its options. */
const searched: { query: unknown; options: unknown }[] = [];

/**
 * The tools with the results of a search given by the test; `before` — the list the customer has
 * before the search (part 5h: the same list is not sent again); `links` — the links of the hotels.
 */
const toolsFinding = (
  results: SearchResults,
  options: {
    before?: ShownOffer[];
    links?: ConstructorParameters<typeof AiTools>[8];
    linkSearch?: ConstructorParameters<typeof AiTools>[10];
    /** The results of each search by its query, instead of `results` (part 5i). */
    answer?: (query: SearchQuery) => SearchResults;
    datePrices?: { checkIn: string; price: number; currency: string }[];
    /** The cities the country is sold from (stage 9, part 3). */
    departuresTo?: string[];
    /** The countries a place passed as the country is in (stage 10, part 7). */
    countriesOfPlace?: string[] | (() => Promise<string[]>);
    /** The countries stopped by the setting (stage 10, part 7, the final check). */
    stopped?: string[];
    /** The parts of the list the customer got last (stage 10, part 40); none — not told. */
    sent?: string[] | null;
  } = {},
) => {
  let numbered = false;
  return new AiTools(
    {
      search: (query, searchOptions) => {
        searched.push({ query, options: searchOptions });
        return Promise.resolve(options.answer?.(query) ?? results);
      },
      ...(options.datePrices === undefined
        ? {}
        : { datePrices: () => Promise.resolve(options.datePrices!) }),
      ...(options.departuresTo === undefined
        ? {}
        : { departuresTo: () => Promise.resolve(options.departuresTo!) }),
      ...(options.countriesOfPlace === undefined
        ? {}
        : {
            countriesOfPlace:
              typeof options.countriesOfPlace === 'function'
                ? options.countriesOfPlace
                : () => Promise.resolve(options.countriesOfPlace as string[]),
          }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      // The current list: the offers of the results, as ConversationOffers places them.
      current: () =>
        Promise.resolve(
          !numbered
            ? (options.before ?? [])
            : results.kind === 'results'
              ? results.offers.map(shownOf)
              : [],
        ),
      ...(options.sent === undefined ? {} : { sentList: () => Promise.resolve(options.sent!) }),
    },
    options.stopped === undefined
      ? settings
      : ({
          get: (key: SettingKey) =>
            Promise.resolve(
              key === 'ai.stoppedDestinations'
                ? { countries: options.stopped?.join(', '), reason: 'визовый режим' }
                : settingDefinition(key).default,
            ),
        } as never),
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    options.links,
    undefined,
    options.linkSearch,
  );
};

const SEARCH = {
  departure: null,
  country: 'ОАЭ',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: 100_000,
  budget_currency: 'KGS',
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the tool search_tours and a budget it could not apply (stage 4, part 7)', () => {
  const results: SearchResults = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: 1,
    offers: [OFFER],
  };
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

  it('tells the model which rates were missing, so it does not call the tours within the budget', async () => {
    const tools = toolsFinding({ ...results, budgetMissingRates: ['USD'] });

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'found',
      budget_missing_rates: ['USD'],
      offers: [
        {
          offer: '№1',
          price: '1 524 USD',
          price_kgs: null,
          room: 'Deluxe Suite',
          placement: '2ADL',
        },
      ],
    });
    // The AI's search: one offer per hotel, the links with the searches of the missing ones.
    expect(searched.at(-1)?.options).toMatchObject({ forAi: true });
    const search = tools.definitions.find((definition) => definition.name === 'search_tours');
    expect(search?.description).toContain('budget_missing_rates');
  });

  it('says nothing of the budget when it applied to every offer', async () => {
    const result = await toolsFinding(results).call(
      'search_tours',
      JSON.stringify(SEARCH),
      context,
    );

    expect(result.output).not.toHaveProperty('budget_missing_rates');
  });
});

describe('the list of the offers the customer gets after search_tours (stage 6, part 5g)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
  const resultsOf = (offers: OfferSummary[]): SearchResults => ({
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: offers.length,
    offers,
  });
  const search = JSON.stringify({
    ...SEARCH,
    departure: 'Бишкек',
    resorts: ['Шарджа'],
    budget_max: null,
    budget_currency: null,
  });

  it('gives the turn the list of the current list, from №1, with one short link of each hotel and none of a tour, and tells the model not to write it', async () => {
    const red = {
      ...OFFER,
      hotelLink: 'https://www.booking.com/hotel/ae/red-castle.html?aid=304142',
      tourLink: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
    };
    const tulip = {
      ...OFFER,
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02',
      hotel: 'ROYAL TULIP HOTEL',
      price: 1_610,
      tourLink: 'https://kompastour.com/kg/rus/tours/uae/royal_tulip/?tour_id=0x2',
    };

    const result = await toolsFinding(resultsOf([red, tulip])).call(
      'search_tours',
      search,
      context,
    );

    expect(result.list).toMatchObject({ kind: 'hotels', count: 2 });
    const lines = result.list!.text.split('\n');
    expect(lines[1]).toBe('Шарджа из Бишкека');
    // Stage 10, part 32a: the airline of the list in its head, alone; part 47: with the kind.
    expect(lines).toContain('✈️ Flydubai, регулярный рейс');
    expect(lines).toContain('№1 Red Castle Hotel 4* (Шарджа)');
    expect(lines).toContain('RO    Deluxe Suite / 2ADL');
    expect(lines).toContain('№2 Royal Tulip Hotel 4* (Шарджа)');
    expect(lines).toContain('https://www.booking.com/hotel/ae/red-castle.html');
    expect(result.list!.text.match(/https:/g)).toHaveLength(1);
    expect(result.list!.text).not.toContain('/tours/');
    expect(result.output).toMatchObject({ customer_gets_list: true });
    expect(result.output['message']).toContain('клиент получит перед твоим ответом');
    // Stage 10, part 9: the model is not to tell the customer how the list is sent.
    expect(result.output['message']).toContain(
      'о том, что список пришёл отдельно, клиенту не пиши',
    );
    // ai-eval (stage 9, part 1): the three parts of the reply on lines of their own.
    expect(result.output['message']).toContain(
      'каждое отдельной строкой, по одному предложению в строке',
    );
    // Stage 10, part 5: one question — of the bed or the rooms when the rules say so.
    expect(result.output['message']).toContain('закончи одним вопросом');
    expect(JSON.stringify(result.output)).not.toContain('http');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('customer_gets_list');
    expect(description).not.toContain('tour_link');
    expect(description).not.toContain('по-русски');
  });

  it('writes the list in Kyrgyz when the turn is in Kyrgyz (stage 10, part 37b)', async () => {
    const result = await toolsFinding(resultsOf([OFFER])).call('search_tours', search, {
      ...context,
      language: 'ky',
    });

    const lines = result.list!.text.split('\n');
    expect(lines[1]).toBe('Шарджа, Бишкектен учуу');
    expect(lines).toContain('✈️ Flydubai, регулярдуу рейс');
    expect(lines).toContain('№1 Red Castle Hotel 4* (Шарджа)');
    expect(lines).toContain('💰 баалар эсептелген учурга карата актуалдуу');
    expect(result.list!.text).not.toMatch(/взросл|ноч|цены/u);
  });

  it('heads the list with the destination as the customer names it, never a name in Latin letters (part 5h)', async () => {
    const sanya = { ...OFFER, resort: 'Дадунхай' };
    const bay = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', resort: 'Санья бэй' };
    const china = (destination: string | null) =>
      JSON.stringify({
        ...SEARCH,
        country: 'China',
        budget_max: null,
        budget_currency: null,
        destination,
      });

    const named = await toolsFinding(resultsOf([sanya, bay])).call(
      'search_tours',
      china('Хайнань'),
      context,
    );
    expect(named.list!.text.split('\n')[1]).toBe('Хайнань из Бишкека');

    const unnamed = await toolsFinding(resultsOf([sanya, bay])).call(
      'search_tours',
      china(null),
      context,
    );
    expect(unnamed.list!.text.split('\n')[1]).toBe('Вылет из Бишкека');
    expect(unnamed.list!.text).not.toContain('China');
    expect(unnamed.list!.key).toBe('hotels:china|');

    const latin = await toolsFinding(resultsOf([sanya])).call(
      'search_tours',
      china('Hainan'),
      context,
    );
    expect(latin.list!.text.split('\n')[1]).toBe('Дадунхай из Бишкека');
  });

  it('heads the list with the customer’s destination when the direction found is no place in Russian letters (stage 10, part 24)', async () => {
    const sanya = { ...OFFER, resort: 'Дадунхай' };
    const bay = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', resort: 'Санья бэй' };
    const china = JSON.stringify({
      ...SEARCH,
      country: 'Китай',
      budget_max: null,
      budget_currency: null,
      destination: 'Хайнань',
    });
    const dotted: AiSearchResults = { ...resultsOf([sanya, bay]), direction: 'о. Хайнань' };
    const russian: AiSearchResults = { ...resultsOf([sanya, bay]), direction: 'Санья' };

    const named = await toolsFinding(dotted).call('search_tours', china, context);
    const found = await toolsFinding(russian).call('search_tours', china, context);

    expect(named.list!.text.split('\n')[1]).toBe('Хайнань из Бишкека');
    // A direction of Russian letters heads it, as before (stage 10, part 3).
    expect(found.list!.text.split('\n')[1]).toBe('Санья из Бишкека');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    // Stage 10, part 32a: the airline the model read in the tour, the tour, what it includes.
    expect(description).toContain(
      'airline — авиакомпания в списке клиента (прочитанная тобой в tour при выборе, иначе по названию тура или по рейсам)',
    );
    expect(description).toContain('includes — что входит в тур по данным поставщика');
    // Stage 10, part 34b: no cheaper_date.
    expect(description).toContain(
      'dates_room — поиск на несколько номеров: цены dates и cheapest_dates — за один номер этого состава',
    );
  });

  it('heads a list of several resorts with the direction found, never with one resort of it the model passed (stage 10, part 35b)', async () => {
    const sanya = { ...OFFER, resort: 'Дадунхай' };
    const bay = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', resort: 'Санья бэй' };
    const china = JSON.stringify({
      ...SEARCH,
      country: 'Китай',
      budget_max: null,
      budget_currency: null,
      direction: 'Санья бэй',
    });
    // The task of 26.11: the direction found is Kompas's region «о. Хайнань», the model passed
    // «Санья бэй» — the list of the island was headed «Санья бэй из Алматы».
    const island: AiSearchResults = { ...resultsOf([sanya, bay]), direction: 'о. Хайнань' };

    const found = await toolsFinding(island).call('search_tours', china, context);
    const none = await toolsFinding(resultsOf([sanya, bay])).call('search_tours', china, context);
    const one = await toolsFinding(resultsOf([bay])).call('search_tours', china, context);

    expect(found.list!.text.split('\n')[1]).toBe('Хайнань из Бишкека');
    // No direction found: one resort of the list heads it not — the country does.
    expect(none.list!.text.split('\n')[1]).toBe('Китай из Бишкека');
    // Every offer of that resort: it heads the list, as before.
    expect(one.list!.text.split('\n')[1]).toBe('Санья бэй из Бишкека');
  });

  it('cuts the mark of an island only as a word, not the start of «Островной» (stage 10, part 35)', async () => {
    const sanya = { ...OFFER, resort: 'Дадунхай' };
    const bay = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', resort: 'Санья бэй' };
    const china = JSON.stringify({
      ...SEARCH,
      country: 'Китай',
      budget_max: null,
      budget_currency: null,
      destination: 'Хайнань',
    });
    for (const [direction, head] of [
      ['Островной', 'Островной из Бишкека'],
      ['остров Хайнань', 'Хайнань из Бишкека'],
      ['о-в Хайнань', 'Хайнань из Бишкека'],
      ['о.Хайнань', 'Хайнань из Бишкека'],
    ] as const) {
      const results: AiSearchResults = { ...resultsOf([sanya, bay]), direction };
      const found = await toolsFinding(results).call('search_tours', china, context);
      expect([direction, found.list!.text.split('\n')[1]]).toEqual([direction, head]);
    }
  });

  it('sends the same list again when the customer never got it — its reply did not go out (stage 10, part 40)', async () => {
    const offers = [
      OFFER,
      { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', hotel: 'Tulip' },
    ];
    // The current list of the conversation is the same, numbered by a turn the customer wrote over.
    const before = offers.map((offer, at) => ({
      ...shownOf(offer, at),
      id: `${offer.id.slice(0, -2)}9${at}`,
    }));
    const find = (sent: string[] | null) =>
      toolsFinding(resultsOf(offers), { before, sent }).call('search_tours', search, context);

    const lost = await find(null);
    expect(lost.list).toBeDefined();
    expect(lost.output).toMatchObject({ customer_gets_list: true });
    expect(lost.output).not.toHaveProperty('list_unchanged');

    // That list went out: the same one is not sent again.
    const got = await find(lost.list!.parts ?? [lost.list!.text]);
    expect(got.list).toBeUndefined();
    expect(got.output).toMatchObject({ list_unchanged: true });

    // Another list went out last: this one goes.
    const other = await find(['№1 Другой отель']);
    expect(other.list).toBeDefined();
    expect(other.output).not.toHaveProperty('list_unchanged');
  });

  it('sends no list the customer already has — the same hotels, dates, rooms and prices (part 5h)', async () => {
    const offers = [
      OFFER,
      { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', hotel: 'Tulip' },
    ];
    // The same tours found again: new offers, the same list.
    const before = offers.map((offer, at) => ({
      ...shownOf(offer, at),
      id: `${offer.id.slice(0, -2)}9${at}`,
    }));

    const same = await toolsFinding(resultsOf(offers), { before }).call(
      'search_tours',
      search,
      context,
    );
    expect(same.list).toBeUndefined();
    expect(same.output).toMatchObject({ status: 'found', list_unchanged: true });
    expect(same.output).not.toHaveProperty('customer_gets_list');

    const cheaper = before.map((offer) => ({ ...offer, price: offer.price + 10 }));
    const other = await toolsFinding(resultsOf(offers), { before: cheaper }).call(
      'search_tours',
      search,
      context,
    );
    expect(other.list).toBeDefined();
    expect(other.output).not.toHaveProperty('list_unchanged');
  });

  it('starts the searches of the links of the hotels still to be searched and writes the list again with what they found (part 5h)', async () => {
    const runs: unknown[] = [];
    const job = { supplierId: 'kompas', externalId: '1' };
    const links = {
      linkFor: unused,
      pendingSearches: () => Promise.resolve([job]),
      linksFor: (offers: readonly { id: string }[]) =>
        Promise.resolve(
          new Map(
            offers.map((offer) => [
              offer.id,
              { hotel: 'https://www.booking.com/hotel/ae/red-castle.html', tour: null },
            ]),
          ),
        ),
    };
    const linkSearch = {
      run: (searched: unknown) => {
        runs.push(searched);
        return Promise.resolve({ outcome: 'found:booking' });
      },
    };

    const result = await toolsFinding(resultsOf([OFFER]), { links, linkSearch }).call(
      'search_tours',
      search,
      context,
    );

    expect(runs).toEqual([job]);
    expect(result.list!.text).not.toContain('booking.com');
    await result.list!.refresh!.done;
    const again = await result.list!.refresh!.list();
    expect(again!.text).toContain('https://www.booking.com/hotel/ae/red-castle.html');
  });

  it('searches 4–5★ when no stars are named, and any stars when there are none of them (part 5i)', async () => {
    const asked: number[][] = [];
    const tools = toolsFinding(resultsOf([]), {
      answer: (query) => {
        asked.push(query.stars);
        return resultsOf(query.stars.length === 0 ? [OFFER] : []);
      },
    });

    const result = await tools.call('search_tours', search, context);

    expect(asked).toEqual([[4, 5], []]);
    expect(result.output).toMatchObject({
      status: 'found',
      stars_widened: true,
      stars_not_found: [4, 5],
    });
  });

  it('searches any stars when the stars named have nothing, and tells which were not found (stage 10, part 4: «подешевле» as 3★)', async () => {
    const asked: number[][] = [];
    const answer = (found: (stars: number[]) => boolean) => (query: SearchQuery) => {
      asked.push(query.stars);
      return resultsOf(found(query.stars) ? [OFFER] : []);
    };
    const withStars = (stars: number[]) => JSON.stringify({ ...JSON.parse(search), stars });

    // The model's «подешевле»: 3★ or 2–3★ — none on these dates; the customer's 5★ — none either.
    for (const stars of [[3], [2, 3], [5]]) {
      asked.length = 0;
      const result = await toolsFinding(resultsOf([]), {
        answer: answer((one) => one.length === 0),
      }).call('search_tours', withStars(stars), context);
      expect(asked).toEqual([stars, []]);
      expect(result.output).toMatchObject({
        status: 'found',
        stars_widened: true,
        stars_not_found: stars,
      });
    }

    // Nothing without the stars either: nothing found, no stars to tell of.
    asked.length = 0;
    const none = await toolsFinding(resultsOf([]), { answer: answer(() => false) }).call(
      'search_tours',
      withStars([5]),
      context,
    );
    expect(asked).toEqual([[5], []]);
    expect(none.output).toMatchObject({ status: 'nothing_found' });
    expect(none.output).not.toHaveProperty('stars_widened');

    // Found with the stars named: no second search, nothing to tell.
    asked.length = 0;
    const found = await toolsFinding(resultsOf([]), { answer: answer(() => true) }).call(
      'search_tours',
      withStars([3]),
      context,
    );
    expect(asked).toEqual([[3]]);
    expect(found.output).not.toHaveProperty('stars_widened');
    // Every star asked: nothing wider to search.
    asked.length = 0;
    const every = await toolsFinding(resultsOf([]), { answer: answer(() => false) }).call(
      'search_tours',
      withStars([1, 2, 3, 4, 5]),
      context,
    );
    expect(asked).toEqual([[1, 2, 3, 4, 5]]);
    expect(every.output).toMatchObject({ status: 'nothing_found' });
    expect(every.output).not.toHaveProperty('stars_widened');

    const description = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!.description;
    expect(description).toContain('stars_widened: true — звёзд stars_not_found на эти условия нет');
    expect(description).toContain('первой строкой скажи, каких звёзд нет');
  });

  it('tells the meal of the agency’s rule of the list, and that a direction has none of it (stage 10, part 4)', async () => {
    const ruled = await toolsFinding({
      ...resultsOf([OFFER]),
      defaultMeal: ['all_inclusive', 'ultra_all_inclusive'],
    } as AiSearchResults).call('search_tours', search, context);
    expect(ruled.output).toMatchObject({
      default_meal: 'всё включено (AI), ультра всё включено (UAI)',
    });
    expect(ruled.output).not.toHaveProperty('meal_widened');

    const widened = await toolsFinding({
      ...resultsOf([OFFER]),
      mealWidened: true,
      defaultMeal: ['all_inclusive', 'ultra_all_inclusive'],
    } as AiSearchResults).call('search_tours', search, context);
    expect(widened.output).toMatchObject({
      meal_widened: true,
      default_meal: 'всё включено (AI), ультра всё включено (UAI)',
    });

    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('default_meal');
    expect(definition.description).toContain('meal_widened: true');
    expect(definition.description).toContain('среди найденных самых дешёвых вариантов нет питания');
    expect(JSON.stringify(definition.parameters)).toContain(
      'пустой список — не назвал: код возьмёт питание турфирмы',
    );
  });

  it('asks the same search with cheaper when the customer agrees to see the cheaper ones, never a budget not named (stage 10, part 4)', async () => {
    searched.length = 0;
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...JSON.parse(search), cheaper: true }),
      context,
    );
    await toolsFinding(resultsOf([OFFER])).call('search_tours', search, context);

    expect(searched.map((one) => (one.options as { cheaper?: boolean }).cheaper)).toEqual([
      true,
      undefined,
    ]);
    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('cheaper: true');
    expect(definition.description).not.toContain('budget_max ниже цен этого списка');
    expect(JSON.stringify(definition.parameters)).toContain('только в этом поиске');
  });

  it('gives the model the airline and the prices of the dates of a month, never the rating of the guests a hotel has (part 5i; stage 10, part 35a)', async () => {
    // Stage 10, part 35a (the owner, 2026-11-26: «не надо указывать и говорить про рейтинг на
    // букинге»): the rating is known, yet neither the model nor the customer's list gets it.
    const links = {
      linkFor: unused,
      ratingsFor: () => Promise.resolve(new Map([[OFFER.id, { score: 9.3, reviews: 1321 }]])),
    };
    const month = JSON.stringify({
      ...JSON.parse(search),
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    });
    const datePrices = [
      { checkIn: '2026-12-05', price: 1_633.4, currency: 'USD' },
      { checkIn: '2026-12-12', price: 1_499, currency: 'USD' },
    ];

    const result = await toolsFinding(resultsOf([OFFER]), { links, datePrices }).call(
      'search_tours',
      month,
      context,
    );

    expect(result.output).toMatchObject({
      offers: [{ offer: '№1', airline: 'Flydubai' }],
      dates: ['2026-12-05: от 1 633 USD', '2026-12-12: от 1 499 USD'],
    });
    const [listedOffer] = result.output['offers'] as Record<string, unknown>[];
    expect(listedOffer).not.toHaveProperty('guest_rating');
    expect(JSON.stringify(result.output)).not.toMatch(/\/10\b|на Booking/u);
    expect(result.list!.text).not.toMatch(/⭐|\/10\b|на Booking|отзыв/u);

    const week = await toolsFinding(resultsOf([OFFER]), { links, datePrices }).call(
      'search_tours',
      search,
      context,
    );
    expect(week.output).not.toHaveProperty('dates');
  });

  it('names the three cheapest dates of the window and the offers on a block of seats (stage 9, part 1)', async () => {
    const month = JSON.stringify({
      ...JSON.parse(search),
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    });
    const datePrices = [
      { checkIn: '2026-12-05', price: 1_633.4, currency: 'USD' },
      { checkIn: '2026-12-08', price: 1_420, currency: 'USD' },
      { checkIn: '2026-12-12', price: 1_499, currency: 'USD' },
      { checkIn: '2026-12-19', price: 1_710, currency: 'USD' },
      { checkIn: '2026-12-26', price: 1_455, currency: 'USD' },
    ];
    const block = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', hotel: 'Block Hotel' };
    const results = resultsOf([OFFER, block]);
    const tools = new AiTools(
      {
        search: () => Promise.resolve(results),
        datePrices: () => Promise.resolve(datePrices),
      },
      { options: unused },
      {
        number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
        find: unused,
        current: () =>
          Promise.resolve(
            results.kind === 'results'
              ? results.offers.map((offer, at) => ({
                  ...shownOf(offer, at),
                  raw:
                    at === 0
                      ? { tour: 'VN: Dynamic GDS из Бишкека' }
                      : { tour: 'VN: Phu Quoc (BLOCK: SCAT)' },
                }))
              : [],
          ),
      },
      settings,
      { create: unused },
      { active: unused },
    );

    const result = await tools.call('search_tours', month, context);

    expect(result.output).toMatchObject({
      cheapest_dates: [
        { check_in: '2026-12-08', price: '1 420 USD' },
        { check_in: '2026-12-26', price: '1 455 USD' },
        { check_in: '2026-12-12', price: '1 499 USD' },
      ],
      offers: [
        // Stage 10, part 31: «GDS» in the name of the tour — a scheduled flight.
        { offer: '№1', block_package: false, regular_flight: true },
        { offer: '№2', block_package: true },
      ],
    });
    expect((result.output['offers'] as Record<string, unknown>[])[1]).not.toHaveProperty(
      'regular_flight',
    );
    const description = JSON.stringify(
      tools.definitions.find((one) => one.name === 'search_tours'),
    );
    expect(description).toContain('cheapest_dates — три самые дешёвые даты вылета окна');
    expect(description).toContain('block_package: true — готовый пакет на блочных местах');
  });

  it('marks the offers with the night of the New Year in the trip, and asks the window that holds it (stage 9, part 3)', async () => {
    const early = { ...OFFER, checkIn: '2026-12-20', nights: 7 };
    const eve = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', checkIn: '2026-12-27' };

    const result = await toolsFinding(resultsOf([early, eve])).call(
      'search_tours',
      search,
      context,
    );

    const [first, second] = result.output['offers'] as Record<string, unknown>[];
    expect(first).not.toHaveProperty('over_new_year');
    expect(second).toMatchObject({ offer: '№2', over_new_year: true });
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    // Stage 10, part 16: the New Year is an occasion — its day and its departures by the code.
    expect(description).toContain('Новый год — 31 декабря');
    expect(description).toContain('вылеты код подберёт сам');
    expect(description).not.toContain('check_in_from 20 декабря');
  });

  it('says why each offer is in the list, as the search picked it, and tells the model not to reorder it (stage 9, part 3)', async () => {
    const cheap = { ...OFFER };
    const rated = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };

    const result = await toolsFinding({
      ...resultsOf([cheap, rated]),
      picks: { [cheap.id]: 'cheapest', [rated.id]: 'top_rated' },
    }).call('search_tours', search, context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    // Stage 10, part 35a: the place of the best rated stays, but the model is told no rating.
    expect(offers.map((offer) => [offer['offer'], offer['why']])).toEqual([
      ['№1', 'cheapest'],
      ['№2', 'more'],
    ]);
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    // Stage 10, part 65 (the owner, 2026-12-08): no place of a family room in the list.
    expect(description).toContain(
      'Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, пакет с местами на блоке. Не пересортировывай',
    );
    expect(description).not.toMatch(
      /family_room|семейный номер для больших|номер для большой семьи/u,
    );
    expect(description).toContain('why —');
    expect(description).not.toContain('сначала отели с оценкой гостей');
  });

  it('tells the model of no rating of the guests in any tool (stage 10, part 35a)', () => {
    const definitions = toolsFinding(resultsOf([])).definitions;
    for (const definition of definitions) {
      expect([
        definition.name,
        /оценк|guest_rating|top_rated|\/10\b|страница на Booking/u.test(
          definition.description ?? '',
        ),
      ]).toEqual([definition.name, false]);
    }
    expect(
      definitions.find((definition) => definition.name === 'get_offer_details')!.description,
    ).toContain('booking — страница отеля с отзывами гостей (название сайта и цифры не называй)');
  });

  it('gives the reason agency_pick and the note of the agency, and tells the model how to speak of them (stage 10, part 1)', async () => {
    const cheap = { ...OFFER };
    const advised = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };

    const result = await toolsFinding({
      ...resultsOf([cheap, advised]),
      picks: { [cheap.id]: 'cheapest', [advised.id]: 'agency_pick' },
      agencyNotes: { [advised.id]: 'турфирма советует в первую очередь; премиум; новый' },
    }).call('search_tours', search, context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => [offer['offer'], offer['why'], offer['agency_advice']])).toEqual([
      ['№1', 'cheapest', null],
      ['№2', 'agency_pick', 'турфирма советует в первую очередь; премиум; новый'],
    ]);
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('agency_pick — отель, который турфирма советует');
    // Stage 10, part 39 (the agency's manager, 30.11): the agency's hotel is the main advice.
    expect(description).toContain('советуй его первым: главный совет — отель турфирмы');
    expect(description).toContain('agency_advice — справка турфирмы об отеле');
    expect(description).toContain(
      'слова «приоритетный», «список турфирмы», «справочник» клиенту не говори',
    );
  });

  it('gives the line of the beach of the agency hotels where it is known, the list writes none (stage 10, parts 7 and 65); none known — as before', async () => {
    const cheap = { ...OFFER };
    const advised = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };
    const found = {
      ...resultsOf([cheap, advised]),
      picks: { [cheap.id]: 'cheapest' as const, [advised.id]: 'agency_pick' as const },
    };

    const lined = await toolsFinding({ ...found, beachLines: { [advised.id]: 1 } } as never).call(
      'search_tours',
      search,
      context,
    );
    const plain = await toolsFinding(found).call('search_tours', search, context);

    const offers = lined.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['beach_line'])).toEqual([undefined, 1]);
    // Stage 10, part 65: the model gets the line, the customer's list writes none.
    expect(lined.list!.text).not.toContain('🏖');
    expect(JSON.stringify(plain.output)).not.toContain('beach_line');
    expect(plain.list!.text).not.toContain('🏖');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('beach_line — линия пляжа по справке турфирмы');
  });

  it('gives the beach of Booking.com before the agency’s line: on the beach — beachfront and «1-я линия», not — the distance, no line; the hotels of the list read ahead (stage 10, part 52)', async () => {
    const front = { ...OFFER };
    const advised = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };
    const found = {
      ...resultsOf([front, advised]),
      picks: { [front.id]: 'cheapest' as const, [advised.id]: 'agency_pick' as const },
      beachLines: { [advised.id]: 1 },
    };
    const ahead: unknown[] = [];
    const links = {
      linkFor: unused,
      linksFor: () => Promise.resolve(new Map()),
      pendingSearches: () => Promise.resolve([]),
      factsToRead: (offers: readonly { id: string }[]) =>
        Promise.resolve(offers.map((offer) => ({ supplierId: 'kompas', externalId: offer.id }))),
      factsFor: () =>
        Promise.resolve(
          new Map([
            [front.id, { ...NO_FACTS, beachfront: true }],
            [advised.id, { ...NO_FACTS, beach: '355 ft' }],
          ]),
        ),
    };
    const linkSearch = {
      run: unused,
      readFacts: (job: unknown, options: unknown) => {
        ahead.push([job, options]);
        return Promise.resolve({ outcome: 'found' });
      },
    };

    const result = await toolsFinding(found, { links, linkSearch }).call(
      'search_tours',
      search,
      context,
    );

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(
      offers.map((offer) => [offer['beachfront'], offer['beach_distance'], offer['beach_line']]),
    ).toEqual([
      [true, undefined, undefined],
      [false, 'около 110 м', undefined],
    ]);
    // Stage 10, part 65: no line of the beach in the customer's list.
    expect(result.list!.text).not.toContain('🏖');
    await vi.waitFor(() =>
      expect(ahead).toEqual([
        [{ supplierId: 'kompas', externalId: front.id }, { ahead: true }],
        [{ supplierId: 'kompas', externalId: advised.id }, { ahead: true }],
      ]),
    );
  });

  it('tells the cheapest offer beside a list of the agency hotels only, without its hotel, and how to speak of it (stage 10, part 2)', async () => {
    const advised = { ...OFFER, price: 2_529 };
    const found: AiSearchResults = {
      ...resultsOf([advised]),
      picks: { [advised.id]: 'agency_pick' },
      cheapestOther: { price: 1_435, currency: 'EUR', priceKgs: 145_000, resort: 'СТАМБУЛ' },
    };

    const result = await toolsFinding(found).call('search_tours', search, context);

    const other = result.output['cheapest_other'] as Record<string, unknown>;
    expect(Object.keys(other)).toEqual(['price', 'price_kgs', 'resort']);
    expect(other['price']).toMatch(/^1\s435 EUR$/u);
    expect(other['price_kgs']).toMatch(/^≈ 145\s000 сом$/u);
    expect(other['resort']).toBe('Стамбул');
    const plain = await toolsFinding(resultsOf([advised])).call('search_tours', search, context);
    expect(plain.output).not.toHaveProperty('cheapest_other');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain(
      'cheapest_other — в списке только отели, которые советует турфирма',
    );
    expect(description).toContain('отель не называй');
    // The owner, 2026-12-02: no offer of cheaper variants in the answer with the list.
    expect(description).not.toContain('Есть варианты дешевле, показать?');
    expect(description).toContain(
      'cheapest_other используй, только когда клиент сам просит дешевле',
    );
  });

  it('does not tell of the child bed of the cheaper variant when the chosen one does not say it has one, or when the cheaper lacks only the meal (stage 10, part 65, the final review)', async () => {
    const family = {
      ...OFFER,
      room: 'FAMILY ROOM (KING+SINGLE BED)',
      price: 2_496.56,
      childrenAges: [5],
    };
    const cheaper = {
      room: 'STANDARD ROOM',
      placement: '2+1(0-9,99)NO E-BED',
      meal: 'RO',
      price: 2_348.77,
      currency: 'USD',
      priceKgs: null,
    };
    const unknown = await toolsFinding({
      ...resultsOf([family]),
      choices: {
        [family.id]: {
          why: ['child_bed'],
          childBed: 'unknown',
          minuses: ['child_bed_unknown'],
          cheaper,
          variants: 10,
        },
      },
    }).call('search_tours', search, context);
    const unknownChoice = (unknown.output['offers'] as Record<string, unknown>[])[0]![
      'room_choice'
    ] as Record<string, unknown>;
    expect(unknownChoice).not.toHaveProperty('cheaper_without_child_bed');
    expect(unknownChoice['cheaper']).not.toBeNull();
    const meal = await toolsFinding({
      ...resultsOf([family]),
      choices: {
        [family.id]: {
          why: ['meal'],
          childBed: 'yes',
          minuses: [],
          cheaper,
          variants: 10,
        },
      },
    }).call('search_tours', search, context);
    const mealChoice = (meal.output['offers'] as Record<string, unknown>[])[0]![
      'room_choice'
    ] as Record<string, unknown>;
    expect(mealChoice).not.toHaveProperty('cheaper_without_child_bed');
  });

  it('tells the model why the variant of a hotel suits a family, and its cheaper variant (stage 9, part 6)', async () => {
    const family = {
      ...OFFER,
      room: 'FAMILY ROOM (KING+SINGLE BED)',
      price: 2_496.56,
      childrenAges: [5],
    };
    const other = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 2_700 };

    const result = await toolsFinding({
      ...resultsOf([family, other]),
      choices: {
        [family.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          minuses: ['room_only', 'night_flight'],
          cheaper: {
            room: 'STANDARD ROOM',
            placement: '2+1(0-9,99)NO E-BED',
            meal: 'RO',
            price: 2_348.77,
            currency: 'USD',
            priceKgs: null,
          },
          variants: 10,
        },
      },
    }).call('search_tours', search, context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['room_choice'])).toEqual([
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [
          'среди вариантов этого отеля, подходящих под запрос и по месту ребёнку, нет варианта с питанием',
          'вылет глубокой ночью',
        ],
        cheaper:
          'Standard Room / 2+1(0-9,99)No E-Bed, RO — 2 349 USD: ребёнок без отдельной кровати',
        // Stage 10, part 65: no line of the list — whether to ask of the bed, by the cheaper.
        cheaper_without_child_bed: true,
      },
      null,
    ]);
    // The customer's list says nothing of the choice (stage 10, part 65).
    expect(result.list!.text).not.toContain('👪');
    expect(result.list!.text).not.toContain('дешевле');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('room_choice — ');
    expect(description).toContain(
      'suits — чем он подходит (у каждого ребёнка своё спальное место, питание)',
    );
    expect(description).not.toContain('list_line');
    expect(description).toContain(
      'cheaper_without_child_bed: true — у выбранного варианта ребёнку своё место, а в cheaper ребёнок без',
    );
    // Stage 10, part 5: how to speak of the line and when to ask of the bed — in the rules.
    expect(description).toContain('когда спросить о кровати ребёнку — в правилах');
    expect(description).not.toContain('есть cheaper — коротко назови');
    expect(description).toContain('отдельную кровать ребёнку и семейный номер не обещай');
    // Stage 10, part 67: a minus (no bed of the child's own) is told by the rules, not unasked.
    expect(description).toContain(
      'minuses — чем не подходит (не скрывай, когда говоришь о нём; когда говорить — в правилах)',
    );
    expect(description).not.toContain('скажи об этом честно');
    expect(description).toContain('что писать — в message');
    const hotelTours = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'find_hotel_tours',
    )!.description;
    // Stage 10, part 5: a hotel of the list shown is answered by its number, not searched again.
    expect(hotelTours).toContain('которого нет в показанной подборке');
    expect(hotelTours).not.toContain('в том числе когда его не было');
  });

  it('does not tell the model of a bed of its own for one adult and a child: two places of a room for two (stage 9, part 6b)', async () => {
    const pair = {
      ...OFFER,
      room: 'DELUXE (DOUBLE BED)',
      adults: 1,
      childrenAges: [4],
      price: 1_800,
    };

    const result = await toolsFinding({
      ...resultsOf([pair]),
      choices: {
        [pair.id]: {
          why: [],
          childBed: 'yes',
          minuses: [],
          cheaper: null,
          variants: 10,
        },
      },
    }).call('search_tours', search, context);

    const [first] = result.output['offers'] as { room_choice: { suits: string[] } }[];
    expect(first!.room_choice.suits).toEqual([]);
  });

  it('sends Instagram the short list in parts, and gives the model only the offers listed (stage 9, part 3)', async () => {
    const many = Array.from({ length: 16 }, (_, at) => ({
      ...OFFER,
      id: `019244c8-9f2e-7f1a-8a5b-${String(at + 1).padStart(12, '0')}`,
      hotel: 'Ж'.repeat(60),
      room: 'Ж'.repeat(90),
      price: 1_000 + at,
    }));

    const result = await toolsFinding(resultsOf(many)).call('search_tours', search, {
      ...context,
      channel: 'instagram',
    });

    expect(result.list!.parts!.length).toBeLessThanOrEqual(3);
    expect(result.list!.count).toBeLessThan(16);
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers).toHaveLength(result.list!.count);
    expect(result.output['list_shows']).toBe(result.list!.count);
    expect(String(result.output['message'])).toContain('поместились');
    // Stage 10, part 55: the list goes first and asks nothing — the reply's text after it asks.
    expect(String(result.output['message'])).not.toContain('Список в Instagram');
    expect(result.list!.text.endsWith('?')).toBe(false);
  });

  /** Eight families' hotels for Instagram with the choice of a bed of the child's own and a cheaper variant. */
  const familyHotels = () => {
    const many = Array.from({ length: 8 }, (_, at) => ({
      ...OFFER,
      id: `019244c8-9f2e-7f1a-8a5b-${String(at + 1).padStart(12, '0')}`,
      hotel: `${'Ж'.repeat(50)} ${at + 1}`,
      childrenAges: [4],
      price: 4_000 + at * 100,
    }));
    const choices = Object.fromEntries(
      many.map((offer) => [
        offer.id,
        {
          why: ['child_bed'],
          childBed: 'yes',
          minuses: [],
          cheaper: {
            room: 'STANDARD ROOM',
            placement: '2+1(0-9,99)NO E-BED',
            meal: 'RO',
            price: offer.price - 150,
            currency: 'USD',
            priceKgs: null,
          },
          variants: 10,
        },
      ]),
    );
    return { many, results: { ...resultsOf(many), choices } as SearchResults };
  };
  it('sends the list of Instagram written again with the links: no line of a family’s choice to lose (stage 10, part 65)', async () => {
    const { results } = familyHotels();
    const links = {
      linkFor: unused,
      pendingSearches: () => Promise.resolve([{ supplierId: 'kompas', externalId: '1' }]),
      linksFor: (offers: readonly { id: string }[]) =>
        Promise.resolve(
          new Map(
            offers.map((offer) => [
              offer.id,
              {
                hotel: `https://www.booking.com/hotel/cn/${'h'.repeat(10)}-${offer.id}.html`,
                tour: null,
              },
            ]),
          ),
        ),
    };
    const linkSearch = { run: () => Promise.resolve({ outcome: 'found:booking' }) };

    const result = await toolsFinding(results, { links, linkSearch }).call('search_tours', search, {
      ...context,
      channel: 'instagram',
    });

    const offers = result.output['offers'] as { room_choice: Record<string, unknown> }[];
    expect(offers.every((offer) => !('list_line' in offer.room_choice))).toBe(true);
    expect(result.list!.text).not.toContain('👪');
    await result.list!.refresh!.done;
    const again = await result.list!.refresh!.list();
    expect(again).not.toBeNull();
    expect(again!.text).toContain('https://www.booking.com/hotel/cn/');
  });

  it('gives no list when nothing was found: the earlier list is not sent again', async () => {
    const result = await toolsFinding(resultsOf([])).call('search_tours', search, context);

    expect(result.output).toMatchObject({ status: 'nothing_found', offers: [] });
    expect(result.list).toBeUndefined();
    expect(result.output).not.toHaveProperty('customer_gets_list');
  });
});

describe('the tool get_search_options', () => {
  it('gives the names of the catalog on one line, 100 characters at most', async () => {
    const long = 'Н'.repeat(150);
    const tools = toolsWith({
      departures: ['Бишкек\nи ещё строка'],
      countries: [long, 'Турция'],
      resorts: ['Кемер\u0007'],
      meals: ['  AI  '],
      stars: [4, 5],
      suppliers: [],
      unavailable: null,
    });

    const result = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: 'Турция' }),
      { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' },
    );

    expect(result.error).toBeUndefined();
    expect(result.output).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      departures: ['Бишкек и ещё строка'],
      countries: [`${'Н'.repeat(100)}…`, 'Турция'],
      resorts: ['Кемер'],
      meals: ['AI'],
      stars: [4, 5],
      // ai-eval ru-37 (stage 9, part 1): the agency's seasons and flights of a direction named.
      season_notes: SETTINGS['ai.seasonNotes'].default.notes,
    });
  });
});

describe('the steps of the model before a search (stage 10, part 49)', () => {
  it('tells the model not to call get_search_options before search_tours: the search checks the names itself', () => {
    const tools = toolsWith({
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [],
      unavailable: null,
    });
    const description =
      tools.definitions.find((one) => one.name === 'get_search_options')?.description ?? '';

    expect(description).toMatch(/^Справочник каталога поставщика/u);
    for (const words of [
      'Перед search_tours не вызывай: названия search_tours сверяет сам',
      'unknown_name без подходящего варианта',
      'откуда или куда можно полететь',
      'country_not_sold_from',
      'season_notes',
    ]) {
      expect([words, description.includes(words)]).toEqual([words, true]);
    }
  });
});

describe('the country of get_search_options not sold from the city (stage 10, part 49)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
  /** The catalog: Thailand is sold from Almaty only, Hainan is a place of China, Turkey from Bishkek. */
  const tools = (withCities = true) =>
    new AiTools(
      withCities
        ? {
            search: unused,
            departuresTo: (country: string) =>
              Promise.resolve(
                country === 'Таиланд' ? ['Алматы'] : country === 'Турция' ? ['Бишкек'] : [],
              ),
            countriesOfPlace: (place: string) =>
              Promise.resolve(place === 'Хайнань' ? ['Китай'] : []),
          }
        : { search: unused },
      {
        options: (query) =>
          Promise.resolve({
            departures: ['Алматы', 'Бишкек'],
            countries: ['Турция'],
            resorts: query.country === 'Турция' ? ['Кемер'] : [],
            meals: [],
            stars: query.country === 'Турция' ? [4, 5] : [],
            suppliers: [],
            unavailable: null,
          }),
      },
      { number: unused, find: unused, current: unused },
      settings,
      { create: unused },
      { active: unused },
    );
  const ask = (country: string, withCities = true) =>
    tools(withCities).call(
      'get_search_options',
      JSON.stringify({ departure: null, country }),
      context,
    );

  it('names the cities a country is sold from when the city asked sells none of it', async () => {
    const result = await ask('Таиланд');

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({
      departure: 'Бишкек',
      country: 'Таиланд',
      resorts: [],
      country_not_sold_from: true,
      sold_from: ['Алматы'],
    });
  });

  it('names the country of a place, and tells a country no catalog has', async () => {
    expect((await ask('Хайнань')).output).toMatchObject({ place_countries: ['Китай'] });
    expect((await ask('Хайнань')).output).not.toHaveProperty('country_unknown');
    expect((await ask('Атлантида')).output).toMatchObject({ country_unknown: true });
  });

  it('tells nothing more of a country sold from the city, or without the cities of the catalog', async () => {
    const sold = await ask('Турция');
    expect(sold.output).toMatchObject({ resorts: ['Кемер'] });
    for (const field of [
      'country_not_sold_from',
      'sold_from',
      'country_unknown',
      'place_countries',
    ]) {
      expect(sold.output).not.toHaveProperty(field);
      expect((await ask('Таиланд', false)).output).not.toHaveProperty(field);
    }
  });
});

describe('the directions not sold now (stage 6, part 5l)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
  const reason = settingDefinition('ai.stoppedDestinations').default as { reason: string };
  const notUsed = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d99',
    total: 0,
    offers: [],
    suppliers: [],
    partial: false,
  } as unknown as SearchResults;

  it('does not search for Egypt: it tells the model the direction is not sold', async () => {
    searched.length = 0;
    const result = await toolsFinding(notUsed).call(
      'search_tours',
      JSON.stringify({ ...SEARCH, country: 'египет' }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'destination_stopped',
      country: 'египет',
      reason: reason.reason,
    });
    // Facts only: how to say it is the prompt's (stage 10, part 25; the owner, 2026-11-23).
    expect(result.output['message']).toContain('сейчас временно не продаётся');
    expect(result.output['message']).toContain('suggest_destinations');
    expect(result.output['message']).not.toContain('одной короткой строкой');
    expect(searched).toHaveLength(0);
  });

  it('refuses a resort of the stopped direction too', async () => {
    searched.length = 0;
    const result = await toolsFinding(notUsed).call(
      'search_tours',
      JSON.stringify({ ...SEARCH, country: 'Турция', resorts: ['Хургада'] }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'destination_stopped' });
    expect(searched).toHaveLength(0);
  });

  it('hides Egypt from the lists of get_search_options and refuses to open it', async () => {
    const tools = toolsWith({
      departures: ['Бишкек'],
      countries: ['Египет', 'Турция'],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [],
      unavailable: null,
    });

    const lists = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: null }),
      context,
    );
    expect(lists.output['countries']).toEqual(['Турция']);

    const opened = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: 'Египет' }),
      context,
    );
    expect(opened.output).toMatchObject({ status: 'destination_stopped' });
  });

  describe('an offer shown before its direction was stopped', () => {
    const offerOf = (fields: Partial<ShownOffer>) =>
      ({
        id: 'offer-1',
        resortName: 'Красное море',
        adults: 2,
        childrenAges: [],
        ...fields,
      }) as ShownOffer;
    const toolsShowing = (offer: ShownOffer, called: string[]) =>
      new AiTools(
        { search: unused },
        { options: unused },
        { number: unused, find: () => Promise.resolve(offer), current: unused },
        settings,
        {
          create: () => {
            called.push('create');
            return unused();
          },
        },
        { active: unused },
        undefined,
        undefined,
        undefined,
        {
          variantsOf: () => {
            called.push('variantsOf');
            return unused();
          },
        },
      );
    const lead = JSON.stringify({
      offer: '№2',
      list: null,
      customer_name: 'Алия',
      accepted_price: null,
      children_ages_assumed: null,
      customer_phone: null,
    });
    const variants = JSON.stringify({ offer: '№2', list: null });

    it('makes no lead and no new list of it', async () => {
      const called: string[] = [];
      const tools = toolsShowing(offerOf({ searchCountry: 'Египет' }), called);

      const created = await tools.call('create_lead', lead, context);
      const listed = await tools.call('get_hotel_variants', variants, context);

      expect(created.output).toMatchObject({ status: 'destination_stopped', country: 'Египет' });
      expect(listed.output).toMatchObject({ status: 'destination_stopped', country: 'Египет' });
      expect(listed.list).toBeUndefined();
      expect(called).toEqual([]);
    });

    it('goes by the resort when the search names no country', async () => {
      const called: string[] = [];
      const tools = toolsShowing(offerOf({ searchCountry: null, resortName: 'Хургада' }), called);

      const created = await tools.call('create_lead', lead, context);

      expect(created.output).toMatchObject({ status: 'destination_stopped', country: 'Хургада' });
      expect(called).toEqual([]);
    });

    it('makes no lead in a name the customer did not give: it asks for it (stage 9, part 3)', async () => {
      for (const name of [
        'не указано',
        'Не указан',
        'неизвестно',
        'Клиент',
        'unknown',
        '-',
        'N/A',
        'Ф',
      ]) {
        const called: string[] = [];
        const tools = toolsShowing(offerOf({ searchCountry: 'Турция' }), called);

        const created = await tools.call(
          'create_lead',
          JSON.stringify({
            offer: '№2',
            list: null,
            customer_name: name,
            accepted_price: null,
            children_ages_assumed: null,
            customer_phone: null,
          }),
          context,
        );

        expect([name, created.output['error']]).toEqual([name, 'name_missing']);
        expect(String(created.output['message'])).toContain('спроси имя и фамилию');
        expect(called).toEqual([]);
      }
    });

    it('goes on as usual for a direction that is sold', async () => {
      const called: string[] = [];
      const tools = toolsShowing(offerOf({ searchCountry: 'Турция', resortName: 'Кемер' }), called);

      await tools.call('create_lead', lead, context).catch(() => undefined);
      await tools.call('get_hotel_variants', variants, context).catch(() => undefined);

      expect(called).toEqual(['create', 'variantsOf']);
    });
  });
});

describe('a direction not sold from the customer’s city (stage 9, part 3)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
  const found: SearchResults = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: 1,
    offers: [{ ...OFFER, resort: 'Пхукет' }],
  };
  const unknown = {
    kind: 'unknown' as const,
    field: 'country' as const,
    values: ['Тайланд'],
    options: ['Турция'],
  };
  const failed: SearchResults = {
    ...found,
    total: 0,
    offers: [],
    suppliers: [
      {
        supplier: 'kompas',
        name: 'Kompas',
        outcome: 'failed',
        requests: 1,
        offers: 0,
        narrowed: false,
        error: 'timeout',
        busy: false,
        skipReason: null,
      },
    ],
  };
  const thailand = JSON.stringify({
    ...SEARCH,
    country: 'Тайланд',
    budget_max: null,
    budget_currency: null,
    destination: 'Пхукет',
  });
  const fromAlmaty = (bishkek: SearchResponse) => (query: SearchQuery) =>
    (query.departure === 'Алматы' ? found : bishkek) as SearchResults;

  it('searches from the first city of the setting that sells it, and says so: the list is of that city', async () => {
    searched.length = 0;
    const result = await toolsFinding(found, {
      answer: fromAlmaty(unknown),
      departuresTo: ['Алматы', 'Астана'],
    }).call('search_tours', thailand, context);

    expect(searched.map((one) => (one.query as SearchQuery).departure)).toEqual([
      'Бишкек',
      'Алматы',
    ]);
    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.output['departure_note']).toBe(
      'Из Бишкека это направление сейчас не продаётся. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.list!.text.split('\n')[1]).toBe('Пхукет из Алматы');
    expect(result.handoff).toBeUndefined();
  });

  it('tries the city of the setting once when every supplier from the customer’s failed', async () => {
    searched.length = 0;
    const result = await toolsFinding(found, {
      answer: fromAlmaty(failed),
      departuresTo: ['Бишкек', 'Алматы'],
    }).call('search_tours', thailand, context);

    expect(searched).toHaveLength(2);
    expect(result.output).toMatchObject({ departure_used: 'Алматы', departure_changed: true });
    expect(String(result.output['departure_note'])).toContain('поставщики сейчас не отвечают');
  });

  it('shows the list of the city of the setting when nothing departs from the customer’s on the dates (stage 10, part 94)', async () => {
    searched.length = 0;
    const ok = { ...failed.suppliers[0]!, outcome: 'ok' as const, error: null };
    const empty: SearchResults = { ...found, total: 0, offers: [], suppliers: [ok] };
    const result = await toolsFinding(found, {
      answer: fromAlmaty(empty),
      departuresTo: ['Бишкек', 'Алматы'],
    }).call('search_tours', thailand, context);

    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(String(result.output['departure_note'])).toContain(
      'Из Бишкека на эти даты вылетов нет. Варианты найдены с вылетом из Алматы.',
    );
    expect(result.output).not.toHaveProperty('other_departures');
    expect(result.list!.text.split('\n')[1]).toBe('Пхукет из Алматы');
    expect(
      searched
        .map((one) => (one.query as SearchQuery).departure)
        .filter((city) => city === 'Алматы'),
    ).toHaveLength(1);
  });

  it('says where it is sold from when no city of the setting sells it, without a manager', async () => {
    const result = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: ['Ош', 'Астана'],
    }).call('search_tours', thailand, context);

    expect(result.output).toMatchObject({
      status: 'no_route',
      departures_with_route: ['Ош', 'Астана'],
    });
    expect(String(result.output['message'])).toContain('departures_with_route');
    expect(result.handoff).toBeUndefined();
    expect(result.list).toBeUndefined();
  });

  it('searches the country of a direction passed as the country, with the direction, and says so (stage 10, part 7)', async () => {
    searched.length = 0;
    const hainan = JSON.stringify({
      ...JSON.parse(thailand),
      country: 'Хайнань',
      destination: null,
    });
    const result = await toolsFinding(found, {
      answer: (query) => (query.country === 'Китай' ? found : (unknown as never)),
      departuresTo: [],
      countriesOfPlace: ['Китай'],
    }).call('search_tours', hainan, context);

    expect(Object.keys(result.output)[0]).toBe('country_used');
    expect(result.output).toMatchObject({ country_used: 'Китай', status: 'found' });
    expect(searched.map((one) => (one.query as SearchQuery).country)).toEqual(['Хайнань', 'Китай']);
    expect(searched.at(-1)?.options).toMatchObject({ destination: 'Хайнань' });
    expect(result.list).toBeDefined();
    const description = toolsFinding(found).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('country_used — страна направления из country');
  });

  it('names the countries of a direction of several, and answers as before when the country of the one is no answer either (stage 10, part 7)', async () => {
    const several = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай', 'Малайзия'],
    }).call('search_tours', thailand, context);
    expect(several.output).toMatchObject({
      status: 'unknown_name',
      field: 'country',
      place_countries: ['Китай', 'Малайзия'],
    });

    const none = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай'],
    }).call('search_tours', thailand, context);
    expect(none.output).toMatchObject({ status: 'unknown_name', field: 'country' });
    expect(none.output).not.toHaveProperty('country_used');
  });

  it('does not offer a stopped country, nor search it, and keeps the first answer when the catalog fails (stage 10, part 7, the final check)', async () => {
    const stopped = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай', 'Малайзия'],
      stopped: ['Малайзия'],
    }).call('search_tours', thailand, context);
    // Only China is left: it is searched, and found nothing either — the first answer.
    expect(stopped.output).toMatchObject({ status: 'unknown_name', field: 'country' });
    expect(stopped.output).not.toHaveProperty('place_countries');

    const several = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай', 'Малайзия', 'Тайвань'],
      stopped: ['Малайзия'],
    }).call('search_tours', thailand, context);
    expect(several.output).toMatchObject({ place_countries: ['Китай', 'Тайвань'] });

    const failing = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: () => Promise.reject(new Error('the database is down')),
    }).call('search_tours', thailand, context);
    expect(failing.output).toMatchObject({ status: 'unknown_name', field: 'country' });
    expect(failing.output).not.toHaveProperty('place_countries');
    expect(failing.output).not.toHaveProperty('country_used');
  });

  it('returns the first answer, not the list of another country, when the country found has no such direction (final check)', async () => {
    searched.length = 0;
    const first = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
    }).call('search_tours', thailand, context);
    const guarded = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Россия'],
    }).call('search_tours', thailand, context);
    expect(guarded.output).toEqual(first.output);
    expect(guarded.list).toBeUndefined();
  });

  it('answers a country nobody sells as before: the names that would work', async () => {
    const result = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
    }).call('search_tours', thailand, context);

    expect(result.output).toMatchObject({ status: 'unknown_name', field: 'country' });
  });
});

describe('the New Year in the trip and the direction of the country (stage 10, part 3)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
  const resultsOf = (
    offers: OfferSummary[],
    more: Partial<AiSearchResults> = {},
  ): AiSearchResults => ({
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: offers.length,
    offers,
    ...more,
  });
  /** The owner's dialogue of 2026-11-18: Turkey over the New Year, two adults and a child of 6. */
  const owner = {
    ...SEARCH,
    country: 'Турция',
    check_in_from: '2026-12-24',
    check_in_to: '2026-12-31',
    nights_from: 6,
    nights_to: 8,
    children_ages: [6],
    child_places: 'default',
    budget_max: null,
    budget_currency: null,
    new_year: true,
  };
  const DIRECTIONS: AiDirection[] = [
    {
      name: 'Стамбул',
      otherNames: ['Istanbul'],
      hotels: 126,
      price: 1_435,
      currency: 'EUR',
      priceKgs: 145_000,
      tours: ['TR: Стамбул из Бишкека (GDS)'],
      departureTimes: [],
    },
    {
      name: 'Белек',
      otherNames: [],
      hotels: 66,
      price: 1_620,
      currency: 'EUR',
      priceKgs: 164_000,
      tours: ['TR: Анталия из Бишкека (BLOCK: Pegasus Airlines)'],
      departureTimes: ['06:40'],
    },
  ];
  /** Money as the model reads it, its spaces of digits plain. */
  const plainSpaces = (value: unknown): unknown =>
    JSON.parse(JSON.stringify(value).replace(/\s/gu, ' '));

  it('passes the New Year, the direction and the destination to the search', async () => {
    searched.length = 0;
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...owner, direction: 'Анталия', destination: 'Турция' }),
      context,
    );
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...owner, new_year: false }),
      context,
    );

    expect(searched.map((one) => one.options)).toEqual([
      {
        conversationId: context.conversationId,
        pageSize: 8,
        forAi: true,
        newYear: true,
        direction: 'Анталия',
        destination: 'Турция',
        // Stage 10, part 19: no budget — the list of three levels of price.
        levels: true,
        // Stage 10, part 92: the places of the children.
        childPlaces: 'default',
      },
      {
        conversationId: context.conversationId,
        pageSize: 8,
        forAi: true,
        levels: true,
        childPlaces: 'default',
      },
    ]);
  });

  it('asks the direction instead of a list: the cities and resorts with their other names and prices «от», no list to the customer', async () => {
    const result = await toolsFinding(resultsOf([], { total: 192, directions: DIRECTIONS })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'choose_direction', found: 192 });
    expect(result.output).not.toHaveProperty('offers');
    expect(result.output).not.toHaveProperty('customer_gets_list');
    expect(plainSpaces(result.output['directions'])).toEqual([
      {
        direction: 'Стамбул',
        also_named: ['Istanbul'],
        hotels: 126,
        price_from: '1 435 EUR',
        price_from_kgs: '≈ 145 000 сом',
        block_package: false,
        airline: null,
        departure_times: [],
      },
      {
        direction: 'Белек',
        hotels: 66,
        price_from: '1 620 EUR',
        price_from_kgs: '≈ 164 000 сом',
        block_package: true,
        airline: 'Pegasus Airlines',
        departure_times: ['06:40'],
      },
    ]);
    expect(result.output['message']).toContain('Одним сообщением');
    expect(result.output['message']).toContain('«На море», «побережье» — не направление');
    expect(result.output['message']).toContain('первого из directions');
    expect(result.output).not.toHaveProperty('more_directions');

    const unknown = await toolsFinding(
      resultsOf([], { total: 192, directions: DIRECTIONS, directionUnknown: true }),
    ).call('search_tours', JSON.stringify({ ...owner, direction: 'Каппадокия' }), context);
    expect(unknown.output).toMatchObject({ status: 'choose_direction', direction_unknown: true });
  });

  it('names no dearer directions beyond those of the question: the search asks none of more than eight (stage 10, part 4)', async () => {
    const eight: AiDirection[] = Array.from({ length: 8 }, (_, at) => ({
      ...DIRECTIONS[1]!,
      name: `Курорт ${at + 1}`,
      price: 1_000 + at,
    }));
    const result = await toolsFinding(resultsOf([], { total: 40, directions: eight })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    const shown = result.output['directions'] as { direction: string }[];
    expect(shown.map((one) => one.direction)).toEqual(eight.map((one) => one.name));
    expect(result.output).not.toHaveProperty('more_directions');
    expect(result.output['message']).not.toContain('more_directions');
  });

  it('tells the price before the holiday and the New Year missed, heads the list by the direction, and gives no dates of a window over the New Year', async () => {
    const over = { ...OFFER, checkIn: '2026-12-26', nights: 6 };
    const prices = [
      { checkIn: '2026-12-24', price: 900, currency: 'USD' },
      { checkIn: '2026-12-26', price: 1_100, currency: 'USD' },
    ];
    const before = {
      price: 1_200,
      currency: 'USD',
      priceKgs: 105_000,
      checkIn: '2026-12-24',
      nights: 6,
    };

    const result = await toolsFinding(
      resultsOf([over], { direction: 'Анталия', beforeNewYear: before }),
      { datePrices: prices },
    ).call('search_tours', JSON.stringify(owner), context);

    expect(plainSpaces(result.output['before_new_year'])).toEqual({
      price: '1 200 USD',
      price_kgs: '≈ 105 000 сом',
      check_in: '2026-12-24',
      nights: 6,
    });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('new_year_missed');
    expect(result.list!.text).toContain('Анталия');

    const missed = await toolsFinding(resultsOf([OFFER], { newYearMissed: true })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );
    expect(missed.output).toMatchObject({ status: 'found', new_year_missed: true });
    // Without the New Year a window of a week has its dates, as before.
    const plain = await toolsFinding(resultsOf([OFFER]), { datePrices: prices }).call(
      'search_tours',
      JSON.stringify({ ...owner, new_year: false }),
      context,
    );
    expect(plain.output).toHaveProperty('dates');
  });

  it('tells the model of them in the description, and takes the two fields last', () => {
    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('status choose_direction');
    expect(JSON.stringify(definition.parameters)).toContain('первое из directions');
    expect(definition.description).toContain('в разных городах и курортах');
    expect(definition.description).not.toContain('с курортами (resorts)');
    expect(definition.description).toContain('must_include');
    expect(definition.description).toContain('before_new_year');
    expect(definition.description).toContain('new_year_missed');
    // The direction chosen goes on in the next searches of the country (review of part 3).
    expect(definition.description).toContain('в следующих поисках этой страны');
    expect(definition.description).not.toContain('10 ночей — с 22 по 31 декабря');
    const properties = (definition.parameters as { properties: Record<string, unknown> })
      .properties;
    expect(JSON.stringify(properties['direction'])).toContain('«побережье» — не направление');
    expect(JSON.stringify(properties['direction'])).toContain('also_named');
    // Stage 10, part 34b: the charter and the airline asked, last; part 42 — one_room; part 92 —
    // child_places; part 93 — more_hotels; part 94 — departure_only.
    expect(Object.keys(properties).slice(-11)).toEqual([
      'cheaper',
      'rooms',
      'return_date',
      'must_include',
      'occasion',
      'charter_only',
      'airline',
      'one_room',
      'child_places',
      'more_hotels',
      'departure_only',
    ]);
  });
});
