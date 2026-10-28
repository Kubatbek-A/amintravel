import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelVariants, HotelVariantsResult } from '../search/hotel-variants.js';
import { toOfferSummary } from '../search/search-store.js';
import { AiTools } from './ai-tools.js';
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
  toOfferSummary({
    ...OFFER,
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${last}`,
    searchId: VARIANTS_SEARCH,
    externalOfferId: `0x${last}`,
    room,
    price,
  });
const FOUND: HotelVariantsResult = {
  kind: 'found',
  searchId: VARIANTS_SEARCH,
  cached: false,
  total: 3,
  offers: [
    variant('21', 'GARDEN BUNGALOW', 2296),
    variant('22', 'SEA VIEW BUNGALOW', 2355),
    variant('23', 'GARDEN BUNGALOW', 2583),
  ],
};

/** The tools over a service answering `result`; `asked` collects what it was asked. */
function toolsWith(result: HotelVariantsResult, asked: Record<string, unknown>[] = []) {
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
  return new AiTools(
    { search: unused },
    { options: unused },
    {
      number: (_c, ids) => {
        for (const id of ids) if (!numbers.has(id)) numbers.set(id, numbers.size + 3);
        return Promise.resolve(new Map(ids.map((id) => [id, numbers.get(id)!])));
      },
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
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

describe('the tool get_hotel_variants (stage 6, part 5e)', () => {
  it('asks the service for the variants of the offer shown and gives them as a new list, №1, №2, …, with prices written out', async () => {
    const asked: Record<string, unknown>[] = [];
    const result = await ask(toolsWith(FOUND, asked));

    expect(result.error).toBeUndefined();
    expect(asked).toEqual([{ offerId: OFFER.id, conversationId: CONTEXT.conversationId }]);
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
      ['№1', 'Garden bungalow', '2 296 USD'],
      ['№2', 'Sea view bungalow', '2 355 USD'],
      ['№3', 'Garden bungalow', '2 583 USD'],
    ]);
    const text = JSON.stringify(result.output);
    expect(text).not.toContain('6d6a5e2c7f');
    expect(text).not.toContain('0x');
    expect(text).not.toContain('kompas');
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

  it('is the last tool, after send_hotel_photos (the cache of the prompt resets once)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.slice(-3)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
    ]);
  });
});
