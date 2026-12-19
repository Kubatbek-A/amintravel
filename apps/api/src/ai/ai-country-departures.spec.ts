import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The city of the departure of a country by the rule of the agency (stage 10, part 110 — the owner,
 * 2026-12-19: «Надо им показывать в первую очередь туры из Алматы в Дубай … В приоритете из
 * Алматы»): search_tours of a country of `search.countryDepartures`, the customer having named no
 * city, searches from the city of the rule and tells the model so first (`departure_by_rule`); a
 * city named, «только из своего города», another country or no rule — as before.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d21' };
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';

const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f22',
  supplier: 'kompas',
  hotel: 'Rove Dubai Marina',
  resort: 'Dubai Marina',
  stars: 3,
  category: '3*',
  room: 'ROVER ROOM',
  meal: 'BB',
  checkIn: '2026-11-03',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_180,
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

/** The offer as the conversation's current list holds it, first. */
const SHOWN: ShownOffer = {
  id: OFFER.id,
  searchId: SEARCH_ID,
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: OFFER.supplier,
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: '1',
  hotelName: OFFER.hotel,
  resortExternalId: '121',
  resortName: OFFER.resort,
  stars: OFFER.stars,
  category: OFFER.category,
  room: OFFER.room,
  meal: OFFER.meal,
  checkIn: OFFER.checkIn,
  nights: OFFER.nights,
  adults: OFFER.adults,
  childrenAges: OFFER.childrenAges,
  price: OFFER.price,
  currency: OFFER.currency,
  priceKgs: OFFER.priceKgs,
  fxRate: OFFER.kgsRate,
  hotelAvailability: OFFER.hotelAvailability,
  flightThere: OFFER.flightThere,
  flightBack: OFFER.flightBack,
  instantConfirmation: OFFER.instantConfirmation,
  raw: { tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)', placement: '2ADL' },
  hotelKey: null,
  createdAt: new Date('2026-10-14T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
};

/** The tools with the rules `departures` (none — the default) and every search they asked. */
function toolsWith(
  departures?: string,
  more: { fallback?: string; from?: Readonly<Record<string, SearchResults>> } = {},
) {
  const asked: SearchQuery[] = [];
  let numbered = false;
  const results: SearchResults = {
    kind: 'results',
    searchId: SEARCH_ID,
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: 1,
    offers: [OFFER],
  };
  const tools = new AiTools(
    {
      search: (query) => {
        asked.push(query);
        return Promise.resolve(more.from?.[query.departure] ?? results);
      },
      ...(more.fallback === undefined
        ? {}
        : { departuresTo: () => Promise.resolve(['Алматы', 'Ташкент']) }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve(numbered ? [SHOWN] : []),
    },
    {
      get: (key: SettingKey) =>
        Promise.resolve(
          key === 'search.countryDepartures' && departures !== undefined
            ? { departures }
            : key === 'search.fallbackDepartures' && more.fallback !== undefined
              ? { cities: more.fallback }
              : settingDefinition(key).default,
        ),
    } as never,
    { create: unused },
    { active: unused },
  );
  /** The cities the searches departed from, each once. */
  const cities = () => [...new Set(asked.map((query) => query.departure))];
  return { tools, cities };
}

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

const search = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...SEARCH, ...extra }), CONTEXT);

const RULES = 'ОАЭ: Алматы\nОман, Катар: Ташкент';

describe('search_tours of a country of the rule of the departure (stage 10, part 110)', () => {
  it('searches from the city of the rule when the customer named none, and tells the model so first', async () => {
    const { tools, cities } = toolsWith(RULES);

    const result = await search(tools);

    expect(result.error).toBeUndefined();
    expect(cities()).toEqual(['Алматы']);
    expect(Object.keys(result.output)[0]).toBe('departure_by_rule');
    expect(result.output).toMatchObject({ departure_by_rule: 'Алматы', status: 'found' });
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output).not.toHaveProperty('departure_note');
  });

  it('does not tell of the rule when the list is of another city: departure_changed tells it (review of part 110)', async () => {
    const none: SearchResults = {
      kind: 'unknown',
      field: 'country',
      values: ['ОАЭ'],
      options: [],
    } as unknown as SearchResults;
    const { tools, cities } = toolsWith(RULES, {
      fallback: 'Алматы, Ташкент',
      from: { Алматы: none },
    });

    const result = await search(tools);

    expect(cities()).toEqual(['Алматы', 'Ташкент']);
    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Ташкент',
      departure_changed: true,
    });
    expect(result.output).not.toHaveProperty('departure_by_rule');
  });

  it('reads the country in any case and spacing', async () => {
    const { tools, cities } = toolsWith(RULES);

    const result = await search(tools, { country: ' оаэ ' });

    expect(cities()).toEqual(['Алматы']);
    expect(result.output['departure_by_rule']).toBe('Алматы');
  });

  it('searches from the city the customer named, without a word of the rule', async () => {
    const { tools, cities } = toolsWith(RULES);

    const result = await search(tools, { departure: 'Бишкек' });

    expect(cities()).toEqual(['Бишкек']);
    expect(result.output['status']).toBe('found');
    expect(result.output).not.toHaveProperty('departure_by_rule');
  });

  it('searches from the default city when he flies only from his city, of a country without a rule, and without the setting', async () => {
    const only = toolsWith(RULES);
    const home = await search(only.tools, { departure_only: true });
    expect(only.cities()).toEqual(['Бишкек']);
    expect(home.output).not.toHaveProperty('departure_by_rule');

    const turkey = toolsWith(RULES);
    const other = await search(turkey.tools, { country: 'Турция' });
    expect(turkey.cities()).toEqual(['Бишкек']);
    expect(other.output).not.toHaveProperty('departure_by_rule');

    const none = toolsWith();
    const plain = await search(none.tools);
    expect(none.cities()).toEqual(['Бишкек']);
    expect(plain.output).not.toHaveProperty('departure_by_rule');
  });

  it('tells the model of the rule in the descriptions; the airline and the district of the agency’s rules are let in', () => {
    const { tools } = toolsWith();
    const definition = (name: string) =>
      tools.definitions.find((one) => one.name === name) as unknown as {
        description: string;
        parameters: { properties: Record<string, { description?: string }> };
      };
    const searchTours = definition('search_tours');
    expect(searchTours.description).toContain('departure_by_rule — клиент город вылета не называл');
    expect(searchTours.description).toContain(
      'airline — авиакомпания, которую назвал клиент или правила агентства',
    );
    expect(searchTours.parameters.properties['departure']?.description).toContain(
      'departure_by_rule',
    );
    expect(searchTours.parameters.properties['airline']?.description).toContain(
      'или правила агентства для направления',
    );
    expect(searchTours.parameters.properties['resorts']?.description).toContain(
      'Курорты или районы страны (Dubai Marina, Кемер)',
    );
    const hotelTours = definition('find_hotel_tours');
    expect(hotelTours.description).toContain('departure_by_rule — как в search_tours');
    expect(hotelTours.parameters.properties['departure']?.description).toContain(
      'departure_by_rule',
    );
  });
});
