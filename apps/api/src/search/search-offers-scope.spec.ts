import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { resortKey } from './search-catalog.js';
import { SearchService } from './search.service.js';
import type { StoredOffer } from './search-store.js';

/** A stored offer of Turkey: `resort` r1 (Antalya) or r2 (Istanbul), the dates and its hotel. */
const offer = (id: string, resort: 'r1' | 'r2', checkIn: string, nights = 7): StoredOffer =>
  ({
    id,
    searchId: 's1',
    rank: 1,
    supplierId: 'sup',
    hotelExternalId: id,
    hotelKey: `sup:${id}`,
    resortExternalId: resort,
    resortName: resort === 'r1' ? 'Kemer' : 'Taksim',
    room: 'Standard',
    meal: 'AI',
    checkIn,
    nights,
    adults: 2,
    childrenAges: [],
    price: 1000,
    currency: 'USD',
    priceKgs: null,
    raw: {},
  }) as unknown as StoredOffer;

const OFFERS = [
  offer('sea', 'r1', '2026-12-26'),
  offer('sea2', 'r1', '2026-12-10'),
  offer('city', 'r2', '2026-12-26'),
];

/** SearchService.searchOffers over the page `OFFERS` of a search for Turkey. */
const service = () =>
  new SearchService(
    {} as never,
    {
      resortRegions: () =>
        Promise.resolve(
          new Map([
            [resortKey('sup', 'r1'), { name: 'Анталья', latinName: 'Antalya' }],
            [resortKey('sup', 'r2'), { name: 'Стамбул', latinName: 'Istanbul' }],
          ]),
        ),
    } as never,
    {
      page: () => Promise.resolve(OFFERS),
      findSearch: () =>
        Promise.resolve({
          id: 's1',
          query: {
            country: 'Турция',
            meals: [],
            resorts: [],
            checkIn: { from: '2026-12-20', to: '2026-12-30' },
            nights: { from: 7, to: 7 },
          },
        }),
    } as never,
    { get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default) } as never,
    { warn: () => undefined } as never,
    1000,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

const ids = (offers: StoredOffer[]) => offers.map((one) => one.id);

describe('the offers of a search by the direction and the New Year (stage 10, part 13)', () => {
  it('keeps the offers of the direction asked, not the hotels of another one', async () => {
    const found = await service().searchOffers('s1', 500, { direction: 'Анталья' });
    expect(ids(found)).toEqual(['sea', 'sea2']);
  });

  it('keeps the trips over the New Year when asked', async () => {
    const found = await service().searchOffers('s1', 500, {
      direction: 'Анталья',
      newYear: true,
    });
    expect(ids(found)).toEqual(['sea']);
  });

  it('gives the offers as they are without a scope', async () => {
    expect(ids(await service().searchOffers('s1', 500))).toEqual(['sea', 'sea2', 'city']);
  });
});
