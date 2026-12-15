import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelVariants, HotelVariantsResult } from '../search/hotel-variants.js';
import { toOfferSummary } from '../search/search-store.js';
import { AiTools, ONLY_ROOM_ONLY } from './ai-tools.js';
import { NO_FITTING_HOTEL } from './child-bed-asks.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const VARIANTS_SEARCH = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f10';

/** The offer of the owner's case as the conversation was shown it: №1 of the list of hotels. */
const OFFER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '9001',
  hotelName: 'Milana Beach Resort & Spa',
  resortExternalId: '50',
  resortName: 'Фукуок',
  stars: 4,
  category: '4*',
  room: 'GARDEN BUNGALOW',
  meal: 'BB',
  checkIn: '2026-12-17',
  nights: 7,
  adults: 2,
  childrenAges: [4],
  price: 2296,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: new Date('2026-10-28T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
} as ShownOffer;

/** A variant of the hotel as the service gives it back: an offer of the search of the variants. */
const variant = (last: string, room: string, price: number) =>
  toOfferSummary(
    {
      ...OFFER,
      id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${last}`,
      searchId: VARIANTS_SEARCH,
      externalOfferId: `0x${last}`,
      room,
      price,
    },
    'https://www.booking.com/hotel/vn/milana.html?aid=7',
    'https://kompastour.com/kg/rus/tours/vietnam/milana/?tour_id=0x99',
  );
const FOUND: HotelVariantsResult = {
  kind: 'found',
  searchId: VARIANTS_SEARCH,
  cached: false,
  total: 3,
  departure: 'Бишкек',
  offers: [
    variant('21', 'GARDEN BUNGALOW', 2296),
    variant('22', 'SEA VIEW BUNGALOW', 2355),
    variant('23', 'GARDEN BUNGALOW', 2583),
  ],
};

/** The tools over a service answering `result`; `asked` collects what it was asked. */
function toolsWith(
  result: HotelVariantsResult,
  asked: Record<string, unknown>[] = [],
  shown: typeof OFFER = OFFER,
) {
  const settings = {
    get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
  } as never;
  const variants: Pick<HotelVariants, 'variantsOf'> = {
    variantsOf: (offerId, options) => {
      asked.push({ offerId, ...options });
      return Promise.resolve(result);
    },
  };
  // The numbers of the conversation go on after the two offers it was shown (1 and 2).
  const numbers = new Map<string, number>();
  // The offers numbered last: the current list (as ConversationOffers places them).
  let latest: readonly string[] = [];
  return new AiTools(
    { search: unused },
    { options: unused },
    {
      number: (_c, ids) => {
        latest = ids;
        for (const id of ids) if (!numbers.has(id)) numbers.set(id, numbers.size + 3);
        return Promise.resolve(new Map(ids.map((id) => [id, numbers.get(id)!])));
      },
      find: (_c, label) => Promise.resolve(label === '№1' ? shown : undefined),
      current: () =>
        Promise.resolve(
          latest.map((id, at) => {
            const found =
              result.kind === 'found' ? result.offers.find((one) => one.id === id) : undefined;
            return {
              ...OFFER,
              id,
              searchId: VARIANTS_SEARCH,
              room: found!.room,
              price: found!.price,
              raw: { placement: '2 ADL + 1 CHD' },
              number: numbers.get(id)!,
              list: 2,
              index: at + 1,
              current: true,
            };
          }),
        ),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    variants,
  );
}
const ask = (tools: AiTools, offer = '№1', list: number | null = null) =>
  tools.call('get_hotel_variants', JSON.stringify({ offer, list }), CONTEXT);

describe('get_hotel_variants without a meal (stage 10, part 42)', () => {
  it('tells the hotel has nothing but the variants without a meal, no list; asked for them — the list', async () => {
    const asked: Record<string, unknown>[] = [];
    const tools = toolsWith({ ...FOUND, onlyRoomOnly: true }, asked);

    const only = await ask(tools);
    const shown = await tools.call(
      'get_hotel_variants',
      JSON.stringify({ offer: '№1', list: null, room_only: true }),
      CONTEXT,
    );

    expect(only.output).toMatchObject({
      status: 'only_room_only',
      found: 3,
      message: ONLY_ROOM_ONLY,
    });
    expect(only.list).toBeUndefined();
    expect(shown.output['status']).toBe('found');
    expect(asked.map((one) => one['roomOnly'])).toEqual([undefined, true]);
  });
});

describe('get_hotel_variants of a party no variant holds (stage 10, part 92)', () => {
  it('tells «в этом отеле нет» with what to offer, sends no list; the places asked go to the service', async () => {
    const asked: Record<string, unknown>[] = [];
    const tools = toolsWith({ ...FOUND, offers: [], notFitting: 3 }, asked);

    const none = await tools.call(
      'get_hotel_variants',
      JSON.stringify({ offer: '№1', list: null, child_places: 'each_own' }),
      CONTEXT,
    );

    expect(none.output).toMatchObject({
      status: 'no_fitting_rooms',
      child_places: 'each_own',
      message: NO_FITTING_HOTEL,
    });
    expect(none.output['hotel']).toMatchObject({ hotel: OFFER.hotelName });
    expect(none.list).toBeUndefined();
    expect(asked.map((one) => one['places'])).toEqual(['each_own']);
  });
});

describe('get_hotel_variants with the flight asked (stage 10, part 34c)', () => {
  const flightOf = (airline: string) =>
    JSON.stringify({ offer: '№1', list: null, charter_only: null, airline });

  it('asks nothing of an offer of another flight: find_hotel_tours finds the hotel of the one asked', async () => {
    const asked: Record<string, unknown>[] = [];
    const scat = { ...OFFER, raw: { tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' } } as typeof OFFER;

    const result = await toolsWith(FOUND, asked, scat).call(
      'get_hotel_variants',
      flightOf('Air Astana'),
      CONTEXT,
    );

    expect(asked).toEqual([]);
    expect(result.output).toMatchObject({
      status: 'other_flight',
      flight_asked: 'Air Astana',
      offer_airline: 'Sunday Airlines',
    });
    expect(String(result.output['message'])).toContain('find_hotel_tours');
    expect(result.list).toBeUndefined();
  });

  it('asks the variants of the flight asked of an offer of that flight', async () => {
    const asked: Record<string, unknown>[] = [];
    const astana = {
      ...OFFER,
      raw: { tour: 'VN: Фукуок из Алматы (BLOCK: Air Astana)' },
    } as typeof OFFER;

    const result = await toolsWith(FOUND, asked, astana).call(
      'get_hotel_variants',
      flightOf('эйр астана'),
      CONTEXT,
    );

    expect(asked).toEqual([
      {
        offerId: OFFER.id,
        conversationId: CONTEXT.conversationId,
        flight: { charter: false, airline: { name: 'Air Astana', keys: ['airastana'] } },
        places: 'default',
      },
    ]);
    expect(result.output).toMatchObject({ status: 'found' });
  });
});

describe('the tool get_hotel_variants (stage 6, part 5e)', () => {
  it('asks the service for the variants of the offer shown and gives them as a new list, №1, №2, …, with prices written out', async () => {
    const asked: Record<string, unknown>[] = [];
    const result = await ask(toolsWith(FOUND, asked));

    expect(result.error).toBeUndefined();
    // Stage 10, part 92: only the variants that hold the party.
    expect(asked).toEqual([
      { offerId: OFFER.id, conversationId: CONTEXT.conversationId, places: 'default' },
    ]);
    expect(result.output).toMatchObject({
      status: 'found',
      hotel: 'Milana Beach Resort & Spa',
      stars: 4,
      resort: 'Фукуок',
      check_in: '2026-12-17',
      nights: 7,
      adults: 2,
      children_ages: [4],
      found: 3,
    });
    const offers = result.output['offers'] as { offer: string; room: string; price: string }[];
    expect(offers.map((offer) => [offer.offer, offer.room, offer.price])).toEqual([
      ['№1', 'Garden Bungalow', '2 296 USD'],
      ['№2', 'Sea View Bungalow', '2 355 USD'],
      ['№3', 'Garden Bungalow', '2 583 USD'],
    ]);
    // The customer's list (stage 6, part 5g): the hotel and its short link once, the variants by
    // their rooms and placements; the model is told not to write it.
    expect(result.list).toMatchObject({ kind: 'variants', count: 3 });
    const lines = result.list!.text.split('\n');
    expect(lines[1]).toBe('Milana Beach Resort & Spa 4* (Фукуок), вылет из Бишкека');
    expect(lines[2]).toBe('https://www.booking.com/hotel/vn/milana.html');
    expect(lines).toContain('№2 BB    Sea View Bungalow / ребёнок может спать с родителями');
    expect(result.list!.text.match(/https:/g)).toHaveLength(1);
    expect(result.output).toMatchObject({ customer_gets_list: true });
    expect(result.output['message']).toContain('новая подборка');
    expect(result.output['message']).toContain('клиент получит перед твоим ответом');
    // ru-25 of ai-eval (stage 9, part 1): the price of the room asked about is named, from price.
    expect(result.output['message']).toContain(
      'Клиент спросил цену определённого номера — назови цену этого номера одной строкой, как в price',
    );
    const text = JSON.stringify(result.output);
    expect(text).not.toContain('6d6a5e2c7f');
    expect(text).not.toContain('0x');
    expect(text).not.toContain('kompas');
  });

  it('does not ask the supplier of a variant of several rooms: new search_tours with rooms (stage 10, part 13)', async () => {
    const asked: Record<string, unknown>[] = [];
    const room = {
      offerId: 'r1',
      adults: 2,
      childrenAges: [],
      room: 'Standard',
      meal: 'AI',
      price: 1000,
      currency: 'USD',
      priceKgs: null,
    };
    const several = { ...OFFER, raw: { aminRooms: [room, { ...room, offerId: 'r2' }] } };
    const result = await ask(toolsWith(FOUND, asked, several));
    expect(asked).toEqual([]);
    expect(result.output).toMatchObject({ status: 'several_rooms' });
    expect(result.output['message']).toContain('search_tours с rooms');
  });

  it('says when the supplier gave no variants, when it failed, and when the number is unknown', async () => {
    const none = await ask(toolsWith({ ...FOUND, total: 0, offers: [] }));
    expect(none.error).toBeUndefined();
    expect(none.output).toMatchObject({
      status: 'nothing_found',
      hotel: 'Milana Beach Resort & Spa',
    });

    const failed = await ask(toolsWith({ kind: 'failed', error: 'timeout' }));
    expect(failed.error).toBe('supplier_failed');
    expect(JSON.stringify(failed.output)).not.toContain('timeout');

    const gone = await ask(toolsWith({ kind: 'unknown_offer' }));
    expect(gone.error).toBe('unknown_offer');

    const asked: Record<string, unknown>[] = [];
    const unknown = await ask(toolsWith(FOUND, asked), '№9');
    expect(unknown.error).toBe('unknown_offer');
    expect(asked).toEqual([]);
  });

  it('writes the list of the variants in Kyrgyz when the turn is (stage 10, part 37b)', async () => {
    const result = await toolsWith(FOUND).call(
      'get_hotel_variants',
      JSON.stringify({ offer: '№1', list: null }),
      { ...CONTEXT, language: 'ky' },
    );

    const text = result.list!.text;
    expect(text).toContain('\nMilana Beach Resort & Spa 4* (Фукуок), Бишкектен учуу\n');
    expect(text).toContain('\n👫 2 чоң киши, 1 бала (4 жаш)\n');
    expect(text).not.toMatch(/взросл|ноч|вылет/u);
  });

  it('comes after send_hotel_photos, before suggest_destinations (the cache of the prompt resets once each)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    // Stage 10, part 37a: note_for_manager; part 90: find_facts; part 97: the excursion tours last.
    // Stage 10, part 107: set_follow_up last.
    expect(names.slice(-14, -1)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
  });
});
