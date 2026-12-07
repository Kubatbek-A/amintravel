import { type OfferSummary, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { AiSearchResults } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { resortsMissing } from './list-resorts.js';

/*
 * What the model is told of a list beside its offers (stage 10, part 39; the dialogue of 30.11):
 * the resorts the customer named that the list has none of («Анталия и Белек» — five hotels of
 * Belek), and the hotels the guests rate best — no figure («рейтинг выше 8»).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

/** An offer of Turkey in euros of the hotel `hotel` of `resort`, the `at`-th of the results. */
const offerOf = (at: number, hotel: string, resort: string, price: number): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${at}`,
  supplier: 'kompas',
  hotel,
  resort,
  stars: 5,
  category: '5*',
  room: 'STANDARD ROOM',
  meal: 'AI',
  checkIn: '2026-12-28',
  nights: 6,
  adults: 2,
  childrenAges: [],
  price,
  currency: 'EUR',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});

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
  raw: { tour: 'TR: Анталия из Бишкека (Air Kyrgyzstan)' },
  hotelKey: null,
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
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
  searchedAt: '2026-12-01T05:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers,
  ...more,
});

/** The tools with the results of a search given by the test; the list is that of the results. */
const toolsFinding = (results: AiSearchResults) => {
  let numbered = false;
  return new AiTools(
    { search: () => Promise.resolve(results) },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(numbered && results.kind === 'results' ? results.offers.map(shownOf) : []),
    },
    settings,
    { create: unused },
    { active: unused },
  );
};

const searchOf = (resorts: string[]) =>
  JSON.stringify({
    departure: 'Бишкек',
    country: 'Турция',
    resorts,
    check_in_from: '2026-12-28',
    check_in_to: '2026-12-28',
    nights_from: 6,
    nights_to: 6,
    adults: 2,
    children_ages: [],
    meals: [],
    stars: [],
    budget_max: null,
    budget_currency: null,
    destination: null,
    new_year: true,
    direction: null,
    cheaper: false,
    rooms: null,
    return_date: null,
    must_include: null,
    occasion: null,
  });

const INNVISTA = offerOf(1, 'Innvista Hotels Belek', 'Белек', 1_865);
const GLORIA = offerOf(2, 'Gloria Verde Resort', 'Белек', 2_420);
const LARA = offerOf(3, 'Lara Barut Collection', 'Анталья', 2_811);

describe('the resorts named that the list has none of (stage 10, part 39)', () => {
  it('names a resort of two named when every variant is of the other', async () => {
    const result = await toolsFinding(resultsOf([INNVISTA, GLORIA])).call(
      'search_tours',
      searchOf(['Анталья', 'Белек']),
      context,
    );

    expect(result.output['resorts_missing']).toEqual(['Анталья']);
    expect(result.list).toBeDefined();
  });

  it('names none when both are in the list, or one resort was named', async () => {
    const both = await toolsFinding(resultsOf([INNVISTA, LARA])).call(
      'search_tours',
      searchOf(['Анталья', 'Белек']),
      context,
    );
    const one = await toolsFinding(resultsOf([INNVISTA, GLORIA])).call(
      'search_tours',
      searchOf(['Белек']),
      context,
    );

    expect(both.output).not.toHaveProperty('resorts_missing');
    expect(one.output).not.toHaveProperty('resorts_missing');
  });

  it('reads the resorts in any spelling, and names none when a variant is of a resort none names', () => {
    expect(
      resortsMissing(['Анталья', 'Белек'], [{ resort: 'Belek' }, { resort: 'BELEK' }]),
    ).toEqual(['Анталья']);
    // «Lara» may be a part of Antalya: the list is not told to lack it.
    expect(resortsMissing(['Анталья', 'Белек'], [{ resort: 'Белек' }, { resort: 'Lara' }])).toEqual(
      [],
    );
    expect(resortsMissing(['Кемер', 'Белек', 'Сиде'], [{ resort: 'Кемер' }])).toEqual([
      'Белек',
      'Сиде',
    ]);
    expect(resortsMissing(['Белек'], [{ resort: 'Кемер' }])).toEqual([]);
    expect(resortsMissing(['Анталья', 'Белек'], [])).toEqual([]);
  });

  it('tells the model what the field means in the description of search_tours', () => {
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('resorts_missing — клиент назвал несколько курортов');
  });
});

describe('the hotels the guests rate best, no figure (stage 10, part 39)', () => {
  it('marks the variant of the place of the best rated, its reason read as any other', async () => {
    const result = await toolsFinding(
      resultsOf([INNVISTA, GLORIA], {
        picks: { [INNVISTA.id]: 'cheapest', [GLORIA.id]: 'top_rated' },
      }),
    ).call('search_tours', searchOf([]), context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['why'], one['high_guest_score']])).toEqual([
      ['cheapest', undefined],
      ['more', true],
    ]);
    expect(JSON.stringify(result.output)).not.toMatch(/top_rated|\/10|оценк/u);
  });

  it('tells the model to say «с высокими оценками гостей», never a figure', () => {
    expect(AI_RULES).toContain(
      'У варианта high_guest_score: true гости оценивают отель высоко — так и говори: «с высокими оценками гостей», без цифр.',
    );
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('high_guest_score: true');
  });
});

describe('the advice of a list: the agency’s hotel first (stage 10, part 39)', () => {
  it('tells the model to advise the agency’s hotel first, a package after it, and keeps the one question of the choice', async () => {
    const result = await toolsFinding(resultsOf([INNVISTA, GLORIA])).call(
      'search_tours',
      searchOf([]),
      context,
    );
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;

    expect(result.output['message']).toContain(
      'первым — отель, который советует турфирма (why agency_pick)',
    );
    expect(result.output['message']).toContain('закончи одним вопросом: какой нравится');
    expect(description).toContain(
      'agency_pick — отель, который турфирма советует (советуй его первым',
    );
    expect(description).toContain('советуй его первым после отелей турфирмы (agency_pick)');
  });
});
