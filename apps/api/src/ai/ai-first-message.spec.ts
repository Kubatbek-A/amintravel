import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { AiSearchResults } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The first message with a list (stage 10, part 32c; the dialogue of 25.11: «18 января от 1 666
 * USD», «№1 советует наша турфирма», «есть варианты дешевле, от 1 737 USD» — before the customer
 * saw a list of the agency's hotels from 2 242 USD, none of the 18th): the model gets the dates and
 * the prices of the list only, the cheaper offers without a price to say, the number of no variant,
 * the city of the departure without a question.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Ramada Phuket Deevana',
  resort: 'Пхукет',
  stars: 4,
  category: '4*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-26',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 2_242,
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
/** The lowest price of each date of the window, of every hotel of the search. */
const DATE_PRICES = [
  { checkIn: '2027-01-18', price: 1_666, currency: 'USD' },
  { checkIn: '2027-01-20', price: 1_800, currency: 'USD' },
  { checkIn: '2027-01-26', price: 1_990, currency: 'USD' },
  { checkIn: '2027-01-30', price: 2_100, currency: 'USD' },
];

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
  raw: { tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block' },
  hotelKey: null,
  createdAt: new Date('2026-11-25T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

const resultsOf = (
  offers: OfferSummary[],
  more: Partial<AiSearchResults> = {},
): AiSearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-25T05:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers,
  ...more,
});

/** The tools over a search that answers `found` (or `answer` by the query), the dates DATE_PRICES. */
function toolsOf(
  found: AiSearchResults,
  options: { answer?: (query: SearchQuery) => SearchResults; departuresTo?: string[] } = {},
) {
  let numbered = false;
  return new AiTools(
    {
      search: (query) => Promise.resolve(options.answer?.(query) ?? found),
      datePrices: () => Promise.resolve(DATE_PRICES),
      ...(options.departuresTo === undefined
        ? {}
        : { departuresTo: () => Promise.resolve(options.departuresTo!) }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve(numbered ? found.offers.map(shownOf) : []),
    },
    settings,
    { create: unused },
    { active: unused },
  );
}

const SEARCH = JSON.stringify({
  departure: 'Алматы',
  country: 'Таиланд',
  resorts: [],
  check_in_from: '2027-01-15',
  check_in_to: '2027-01-31',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Пхукет',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});

describe('the dates and the prices beside the first list (stage 10, part 32c)', () => {
  it('gives a list of the agency’s hotels only no dates of other hotels, the cheaper ones without a price to say', async () => {
    const agency = resultsOf([OFFER], {
      picks: { [OFFER.id]: 'agency_pick' },
      cheapestOther: { price: 1_737, currency: 'USD', priceKgs: null, resort: 'ПХУКЕТ' },
    });

    const result = await toolsOf(agency).call('search_tours', SEARCH, CONTEXT);

    expect(result.output['cheapest_other']).toMatchObject({ price: '1 737 USD' });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('cheapest_dates');
    expect(result.output).not.toHaveProperty('cheaper_date');
    const plain = await toolsOf(resultsOf([OFFER])).call('search_tours', SEARCH, CONTEXT);
    expect(plain.output['dates']).toHaveLength(4);
  });

  it('marks each cheapest date whether the list has it, a date of the list with the lowest price of the list', async () => {
    const result = await toolsOf(resultsOf([OFFER])).call('search_tours', SEARCH, CONTEXT);

    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2027-01-18', price: '1 666 USD', in_list: false },
      { check_in: '2027-01-20', price: '1 800 USD', in_list: false },
      { check_in: '2027-01-26', price: '2 242 USD', in_list: true },
    ]);
  });

  it('tells the model of the dates in the list and of the cheaper offers without their price', () => {
    const description = toolsOf(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;

    expect(description).toContain('in_list — есть ли на эту дату вариант списка');
    expect(description).toContain(
      'в ответе со списком о более дешёвых вариантах сам не говори и показать их не предлагай',
    );
    expect(description).not.toContain('от этой цены, на этом курорте');
    // Part 32a's fields as they were.
    expect(description).toContain('flight_airlines — авиакомпании прочитанных рейсов варианта');
    expect(description).toContain('includes — что входит в тур по данным поставщика');
  });
});

describe('the variants named before the customer saw the list (stage 10, part 32c)', () => {
  it('tells the model to name the hotel it advises and its number in the list (stage 10, part 55: the list goes first)', async () => {
    const result = await toolsOf(resultsOf([OFFER])).call('search_tours', SEARCH, CONTEXT);

    expect(String(result.output['message'])).toContain(
      'называя отель и его номер в подборке (№1, №2)',
    );
    expect(String(result.output['message'])).not.toContain('посоветуй один-два номера');
    expect(AI_RULES).toContain(
      'посоветуй один-два варианта, называя отель и его номер в подборке (правило о совете ниже)',
    );
    expect(AI_RULES).toContain(
      'о других датах сам не говори и подсказать их не предлагай (когда клиент спросит о датах — по «Как продавать»)',
    );
    expect(AI_RULES).not.toContain('другие даты из dates с ценой «от»');
  });

  it('says the city of the departure first and asks nothing of it: the list goes at once', async () => {
    // Not sold from Bishkek: the catalog knows no such country of its departures.
    const unknown = {
      kind: 'unknown',
      field: 'country',
      values: ['Таиланд'],
      options: ['Турция'],
    } as unknown as SearchResults;
    const result = await toolsOf(resultsOf([OFFER]), {
      answer: (query) => (query.departure === 'Алматы' ? resultsOf([OFFER]) : unknown),
      departuresTo: ['Алматы'],
    }).call(
      'search_tours',
      SEARCH.replace('"departure":"Алматы"', '"departure":"Бишкек"'),
      CONTEXT,
    );

    expect(result.output).toMatchObject({ departure_used: 'Алматы', departure_changed: true });
    expect(result.output['departure_note']).toBe(
      'Из Бишкека это направление сейчас не продаётся. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
  });
});
