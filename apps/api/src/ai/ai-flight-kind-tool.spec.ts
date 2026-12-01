import {
  type OfferSummary,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ListFacts, OfferContents } from '../search/offer-contents.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The kind of the flight and the places of the variants of a list as the model reads them (stage
 * 10, part 47 — the dialogue of 01.12.2026, Phuket from Almaty over the New Year: «а это
 * чартерные рейсы?» was told «в данных не уточнено» of the tour «а/к Air Astana block», and «по
 * этому отелю мест мало» of few seats on the flight there of the whole list).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const BLOCK = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block Ст 2';
const GDS = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS';
const FEW = 'мест мало - если вариант нравится, стоит бронировать быстрее';

/** A variant of the list: its tour and room, the places the supplier says. */
interface Variant {
  tour?: string;
  room?: string;
  hotel?: OfferSummary['hotelAvailability'];
  there?: OfferSummary['flightThere'];
  back?: OfferSummary['flightBack'];
  checkIn?: string;
}

const summaryOf = (at: number, variant: Variant): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${at + 1}`,
  supplier: 'kompas',
  hotel: ['Andaman Beach Hotel Phuket', 'Courtyard By Marriott Phuket', 'Kata Sea Breeze'][at]!,
  resort: 'Пхукет',
  stars: 4,
  category: '4*',
  room: variant.room ?? 'Deluxe',
  meal: 'BB',
  checkIn: variant.checkIn ?? '2026-12-25',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 3_000 + at * 100,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: variant.hotel ?? 'yes',
  flightThere: variant.there ?? 'yes',
  flightBack: variant.back ?? 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});

const shownOf = (offer: OfferSummary, at: number, variant: Variant): ShownOffer => ({
  id: offer.id,
  searchId: SEARCH_ID,
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: { departureId: '9', tourKey: '8534' },
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '67',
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
    ...(variant.tour === undefined ? {} : { tour: variant.tour }),
    checkOut: '2027-01-01',
  },
  hotelKey: null,
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

/** search_tours over these variants, its list read with `facts`. */
function toolsOf(
  variants: readonly Variant[],
  facts: ListFacts = { groups: [], items: new Map() },
) {
  const offers = variants.map((variant, at) => summaryOf(at, variant));
  const results: SearchResults = {
    kind: 'results',
    searchId: SEARCH_ID,
    partial: false,
    cached: false,
    searchedAt: '2026-12-01T05:00:00.000Z',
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
    offers,
  };
  const contents: Pick<OfferContents, 'forOffer' | 'listFacts'> = {
    forOffer: unused,
    listFacts: () => Promise.resolve(facts),
  };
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
        Promise.resolve(
          numbered ? offers.map((offer, at) => shownOf(offer, at, variants[at]!)) : [],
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
    undefined,
    contents,
  );
}

const PHUKET = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-25',
  check_in_to: '2026-12-25',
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

const search = async (variants: readonly Variant[], facts?: ListFacts) =>
  (await toolsOf(variants, facts).call('search_tours', PHUKET, CONTEXT)).output;
const offersOf = (output: Record<string, unknown>) => output['offers'] as Record<string, unknown>[];

describe('the kind of the flight of each variant and of the list (stage 10, part 47)', () => {
  it('tells a list of block tours a charter, each variant and the whole list', async () => {
    const output = await search([{ tour: BLOCK }, { tour: BLOCK }, { tour: BLOCK }]);

    expect(offersOf(output).map((offer) => offer['flight_kind'])).toEqual([
      'charter',
      'charter',
      'charter',
    ]);
    expect(output['flight_kinds']).toBe('charter');
    expect(offersOf(output).some((offer) => 'regular_flight' in offer)).toBe(false);
  });

  it('tells a mixed list mixed, the scheduled flight marked as before', async () => {
    const output = await search([{ tour: BLOCK }, { tour: BLOCK }, { tour: GDS }]);

    expect(offersOf(output).map((offer) => offer['flight_kind'])).toEqual([
      'charter',
      'charter',
      'regular',
    ]);
    expect(output['flight_kinds']).toBe('mixed');
    expect(offersOf(output)[2]).toMatchObject({ regular_flight: true });
  });

  it('tells a list of scheduled flights regular', async () => {
    const output = await search([{ tour: GDS }, { tour: GDS }]);

    expect(output['flight_kinds']).toBe('regular');
  });

  it('reads the kind of the tour, never of the room: «Guest Room - Block» on a GDS tour is a scheduled flight', async () => {
    const output = await search([
      { tour: GDS, room: 'Guest Room - Block' },
      { room: 'Superior - Block' },
      { tour: GDS },
    ]);

    const kinds = offersOf(output).map((offer) => offer['flight_kind'] ?? null);
    expect(kinds).toEqual(['regular', null, 'regular']);
    // A variant whose kind is not known: the list is not said to be all of one kind.
    expect(output).not.toHaveProperty('flight_kinds');
  });
});

describe('the places of the hotel and of the flights apart (stage 10, part 47)', () => {
  it('says few seats on the flight there of every variant once, of the list, and the rooms of each hotel', async () => {
    // The five hotels of the dialogue of 01.12.2026: on request, Courtyard with rooms, the flight
    // there with few seats for all.
    const output = await search([
      { tour: BLOCK, hotel: 'request', there: 'few' },
      { tour: BLOCK, hotel: 'yes', there: 'few' },
      { tour: BLOCK, hotel: 'few', there: 'few' },
    ]);

    expect(output['flight_seats_all']).toBe(`на рейсе туда ${FEW}`);
    const offers = offersOf(output);
    expect(offers.some((offer) => 'flight_seats' in offer)).toBe(false);
    expect(offers.map((offer) => offer['hotel_places'])).toEqual([
      'отель под запрос - менеджер подтвердит',
      'есть',
      'в отеле номеров мало',
    ]);
    expect(offers.some((offer) => 'availability' in offer)).toBe(false);
  });

  it('does not say one flight of variants that fly on different days: the seats of each variant, none of the list', async () => {
    // The review of part 47: few seats on each one's own flight are not «this flight».
    const output = await search([
      { tour: BLOCK, there: 'few' },
      { tour: BLOCK, there: 'few', checkIn: '2026-12-27' },
    ]);

    expect(output).not.toHaveProperty('flight_seats_all');
    expect(offersOf(output).map((offer) => offer['flight_seats'])).toEqual([
      `на рейсе туда ${FEW}`,
      `на рейсе туда ${FEW}`,
    ]);
  });

  it('says the seats of each variant when they differ, with the flight', async () => {
    const output = await search([
      { tour: BLOCK, there: 'few' },
      { tour: BLOCK, back: 'few' },
      { tour: BLOCK },
    ]);

    expect(output).not.toHaveProperty('flight_seats_all');
    expect(offersOf(output).map((offer) => offer['flight_seats'])).toEqual([
      `на рейсе туда ${FEW}`,
      `на рейсе обратно ${FEW}`,
      'есть',
    ]);
  });

  it('tells the model the fields in the description of search_tours', () => {
    const description = JSON.stringify(
      toolsOf([{ tour: BLOCK }]).definitions.find((one) => one.name === 'search_tours'),
    );

    for (const words of [
      'flight_kind — вид рейса варианта: charter — чартерный рейс',
      'flight_kinds — весь список',
      'hotel_places — номера в отеле',
      'flight_seats — места на рейсе',
      'flight_seats_all — у всех вариантов списка мало мест на одном рейсе',
    ]) {
      expect([words, description.includes(words)]).toEqual([words, true]);
    }
    expect(description).not.toMatch(/\bavailability\b/u);
  });
});

describe('the excursions of the variants for the model (stage 10, part 47)', () => {
  const line = (kind: 'flight' | 'hotel' | 'excursion', name: string) => ({
    kind,
    name,
    dateFrom: null,
    dateTo: null,
    url: null,
    stopped: false,
  });
  const PHUKET =
    'Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)';

  it('names the excursion of each variant whose package has one, and none of the others', async () => {
    const withTour = [
      line('flight', 'Алматы -> Пхукет'),
      line('hotel', 'X'),
      line('excursion', PHUKET),
    ];
    const output = await search([{ tour: BLOCK }, { tour: BLOCK }, { tour: BLOCK }], {
      groups: [],
      items: new Map([
        ['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01', withTour],
        ['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', [line('flight', 'Алматы -> Пхукет')]],
      ]),
    });

    const offers = offersOf(output);
    expect(offers[0]!['excursions']).toEqual([
      {
        name: 'Discovery Tour Phuket',
        program: 'Храм Ват Чалонг, змеиная ферма, королевская аптека, ювелирный и латексный центр',
        duration: '5 ч',
        in_price: true,
      },
    ]);
    expect(offers[0]!['includes']).toEqual(['перелёт', 'экскурсия', 'проживание']);
    expect(offers[1]).not.toHaveProperty('excursions');
    expect(offers[2]).not.toHaveProperty('excursions');
    const description = JSON.stringify(
      toolsOf([{ tour: BLOCK }]).definitions.find((one) => one.name === 'search_tours'),
    );
    expect(description).toContain('excursions — экскурсии, включённые в тур');
  });
});
