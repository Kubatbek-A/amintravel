import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { HotelVariants, uniqueVariants, variantsHash, variantsQuery } from './hotel-variants.js';
import type { OfferRecord, SearchStore, StoredOffer } from './search-store.js';

const KEY = {
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  departure: 'Бишкек',
  hotelExternalId: '16531',
  checkIn: '2026-12-17',
  nights: 7,
  adults: 2,
  childrenAges: [4],
};

/** A variant of the hotel of the owner's case as the search would store it. */
const record = (room: string, price: number, extra: Partial<OfferRecord> = {}): OfferRecord => ({
  supplierId: KEY.supplierId,
  externalOfferId: `0x${room.replace(/\s/g, '')}-${price}`,
  request: {},
  hotelExternalId: KEY.hotelExternalId,
  hotelName: 'Milana Beach Resort & Spa',
  resortExternalId: '7',
  resortName: 'Фукуок',
  stars: 4,
  category: '4*',
  room,
  meal: 'BB',
  checkIn: KEY.checkIn,
  nights: 7,
  adults: 2,
  childrenAges: [4],
  price,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  ...extra,
});

describe('the variants of a hotel (stage 6, part 5e)', () => {
  it('keeps the variants of the flight asked only, under a key of their own (stage 10, part 34c)', async () => {
    const saved: { queryHash: string; offers: OfferRecord[] }[] = [];
    const store = {
      findReusable: () => Promise.resolve(undefined),
      save: (input: { queryHash: string; offers: OfferRecord[] }) => {
        saved.push(input);
        return Promise.resolve({ id: `s${saved.length}`, query: {} });
      },
    } as unknown as SearchStore;
    const row = (room: string, price: number, tour: string): SupplierOffer => ({
      externalId: `0x${room}-${price}`,
      hotelExternalId: KEY.hotelExternalId,
      hotelName: 'Wyndham Garden Grandworld Phu Quoc',
      resortExternalId: '7',
      resortName: 'Фукуок',
      category: '****',
      room,
      meal: 'BB',
      checkIn: KEY.checkIn,
      nights: 7,
      price,
      currency: 'USD',
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      stopSale: false,
      request: {},
      details: { tour },
    });
    const adapter = {
      capabilities: new Set(['hotelVariants']),
      listHotelVariants: () =>
        Promise.resolve({
          items: [
            row('DELUXE', 2_569, 'VN: Фукуок из Алматы (BLOCK: Scat)'),
            row('DELUXE', 2_890, 'VN: Фукуок из Алматы (BLOCK: Air Astana)'),
            row('SUITE', 3_400, 'VN: Фукуок из Алматы (BLOCK: Air Astana)'),
          ],
        }),
    };
    const variants = new HotelVariants(
      store,
      {
        findById: () =>
          Promise.resolve({ id: KEY.supplierId, code: 'kompas', name: 'Kompas', enabled: true }),
        adapterFor: () => adapter,
      } as never,
      { get: (key: string) => Promise.resolve(key === 'search.cacheMinutes' ? 5 : {}) } as never,
      { info: () => undefined },
      5_000,
      { linksFor: () => Promise.resolve(new Map()) },
    );
    const offer = {
      id: 'o-1',
      supplierId: KEY.supplierId,
      supplierCode: 'kompas',
      hotelExternalId: KEY.hotelExternalId,
      hotelKey: null,
      externalOfferId: '0x1',
      checkIn: KEY.checkIn,
      nights: KEY.nights,
      adults: KEY.adults,
      childrenAges: KEY.childrenAges,
      price: 2_569,
      currency: 'USD',
      request: {},
    } as unknown as StoredOffer;
    const parent = { query: { departure: 'Алматы', country: 'Вьетнам' } } as never;

    await variants.storedVariants(offer, parent);
    await variants.storedVariants(offer, parent, {
      flight: { charter: false, airline: { name: 'Air Astana', keys: ['airastana'] } },
    });

    expect(saved.map((one) => one.offers.map((record) => [record.room, record.price]))).toEqual([
      [
        ['DELUXE', 2_569],
        ['SUITE', 3_400],
      ],
      [
        ['DELUXE', 2_890],
        ['SUITE', 3_400],
      ],
    ]);
    expect(saved[1]!.queryHash).not.toBe(saved[0]!.queryHash);
    expect(variantsHash({ ...KEY, flight: [] })).toBe(variantsHash(KEY));
  });

  it('leaves the variants without a meal out unless asked, under a key of their own; of nothing else — keeps them (stage 10, part 42)', async () => {
    const saved: { queryHash: string; offers: OfferRecord[] }[] = [];
    const store = {
      findReusable: () => Promise.resolve(undefined),
      save: (input: { queryHash: string; offers: OfferRecord[] }) => {
        saved.push(input);
        return Promise.resolve({
          id: `s${saved.length}`,
          query: {},
          resultCount: input.offers.length,
        });
      },
      findOffer: () => Promise.resolve(offer),
      findSearch: () => Promise.resolve({ query: { departure: 'Дубай', country: 'ОАЭ' } }),
      page: (searchId: string) =>
        Promise.resolve(
          saved[Number(searchId.slice(1)) - 1]!.offers.map((one, at) => ({
            ...one,
            id: `v${at}`,
            searchId,
            rank: at + 1,
            supplierCode: 'kompas',
            hotelKey: null,
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
          })),
        ),
    } as unknown as SearchStore;
    let rows: SupplierOffer[] = [];
    const row = (room: string, meal: string, price: number): SupplierOffer => ({
      externalId: `0x${room}-${meal}-${price}`,
      hotelExternalId: KEY.hotelExternalId,
      hotelName: 'Millennium Place Marina',
      resortExternalId: '7',
      resortName: 'Dubai Marina',
      category: '****',
      room,
      meal,
      checkIn: KEY.checkIn,
      nights: 7,
      price,
      currency: 'USD',
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      stopSale: false,
      request: {},
      details: {},
    });
    const adapter = {
      capabilities: new Set(['hotelVariants']),
      listHotelVariants: () => Promise.resolve({ items: rows }),
    };
    const variants = new HotelVariants(
      store,
      {
        findById: () =>
          Promise.resolve({ id: KEY.supplierId, code: 'kompas', name: 'Kompas', enabled: true }),
        adapterFor: () => adapter,
      } as never,
      {
        get: (key: string) =>
          Promise.resolve(
            key === 'search.cacheMinutes' ? 5 : key === 'search.hotelVariants' ? 15 : {},
          ),
      } as never,
      { info: () => undefined },
      5_000,
      { linksFor: () => Promise.resolve(new Map()) },
    );
    const offer = {
      id: 'o-1',
      searchId: 'parent',
      supplierId: KEY.supplierId,
      supplierCode: 'kompas',
      hotelExternalId: KEY.hotelExternalId,
      hotelKey: null,
      externalOfferId: '0x1',
      checkIn: KEY.checkIn,
      nights: KEY.nights,
      adults: KEY.adults,
      childrenAges: KEY.childrenAges,
      price: 1_937,
      currency: 'USD',
      request: {},
    } as unknown as StoredOffer;
    const parent = { query: { departure: 'Бишкек', country: 'ОАЭ' } } as never;

    rows = [row('Superior', 'ROOM ONLY', 1_937), row('Superior', 'BB', 2_161)];
    await variants.storedVariants(offer, parent);
    await variants.storedVariants(offer, parent, { roomOnly: true });
    rows = [row('Superior', 'ROOM ONLY', 1_937), row('Deluxe', 'RO', 2_100)];
    const only = await variants.variantsOf(offer.id);

    expect(saved.map((one) => one.offers.map((record) => [record.meal, record.price]))).toEqual([
      [['BB', 2_161]],
      [
        ['ROOM ONLY', 1_937],
        ['BB', 2_161],
      ],
      [
        ['ROOM ONLY', 1_937],
        ['RO', 2_100],
      ],
    ]);
    expect(saved[1]!.queryHash).not.toBe(saved[0]!.queryHash);
    expect(variantsHash({ ...KEY, roomOnly: false })).toBe(variantsHash(KEY));
    expect(only).toMatchObject({ kind: 'found', onlyRoomOnly: true });
  });

  it('reuses the variants of the study for as long as the study says, the others for the time of the cache (stage 10, part 49)', async () => {
    const ages: number[] = [];
    const earlier = { id: 'earlier', query: { departure: 'Бишкек' } };
    const store = {
      findReusable: (_hash: string, maxAgeMs: number) => {
        ages.push(maxAgeMs);
        return Promise.resolve(earlier);
      },
    } as unknown as SearchStore;
    const variants = new HotelVariants(
      store,
      { findById: () => Promise.resolve(undefined) } as never,
      { get: (key: string) => Promise.resolve(key === 'search.cacheMinutes' ? 5 : {}) } as never,
      { info: () => undefined },
      5_000,
      { linksFor: () => Promise.resolve(new Map()) },
    );
    const offer = {
      id: 'o',
      supplierId: KEY.supplierId,
      hotelExternalId: KEY.hotelExternalId,
      checkIn: KEY.checkIn,
      nights: KEY.nights,
      adults: KEY.adults,
      childrenAges: KEY.childrenAges,
    } as unknown as StoredOffer;
    const parent = { query: { departure: 'Бишкек' } } as never;

    expect(await variants.storedVariants(offer, parent, { reuseMinutes: 30 })).toEqual({
      kind: 'found',
      search: earlier,
      cached: true,
    });
    await variants.storedVariants(offer, parent);
    // 0 — the study keeps nothing: the supplier is asked (here: not found, so it fails).
    const none = await variants.storedVariants(offer, parent, { reuseMinutes: 0 });
    expect(ages).toEqual([30 * 60_000, 5 * 60_000]);
    expect(none).toEqual({ kind: 'failed', error: 'unavailable' });
  });

  it('hashes the key of the variants apart from any request, the ages in any order', () => {
    const hash = variantsHash(KEY);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(variantsHash({ ...KEY, childrenAges: [4] })).toBe(hash);
    expect(variantsHash({ ...KEY, childrenAges: [4, 2] })).toBe(
      variantsHash({ ...KEY, childrenAges: [2, 4] }),
    );
    for (const change of [
      { nights: 8 },
      { adults: 3 },
      { checkIn: '2026-12-18' },
      { hotelExternalId: '1' },
      { departure: 'Алматы' },
      { supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02' },
      { childrenAges: [] },
    ]) {
      expect(variantsHash({ ...KEY, ...change })).not.toBe(hash);
    }
  });

  it('asks the supplier again for each departure city: the cache never gives the variants of another one', async () => {
    const stored = new Map<string, { id: string; query: { departure: string } }>();
    const store = {
      findReusable: (hash: string) => Promise.resolve(stored.get(hash)),
      save: (input: { queryHash: string; query: { departure: string } }) => {
        const search = { id: `s${stored.size + 1}`, query: input.query };
        stored.set(input.queryHash, search);
        return Promise.resolve(search);
      },
    } as unknown as SearchStore;
    const asked: string[] = [];
    const adapter = {
      capabilities: new Set(['hotelVariants']),
      listHotelVariants: (from: { request: Record<string, string> }) => {
        asked.push(from.request['TOWNFROMINC']!);
        return Promise.resolve({ items: [] });
      },
    };
    const variants = new HotelVariants(
      store,
      {
        findById: () =>
          Promise.resolve({ id: KEY.supplierId, code: 'kompas', name: 'Kompas', enabled: true }),
        adapterFor: () => adapter,
      } as never,
      { get: (key: string) => Promise.resolve(key === 'search.cacheMinutes' ? 5 : {}) } as never,
      { info: () => undefined },
      5_000,
      { linksFor: () => Promise.resolve(new Map()) },
    );
    const offer = (town: string) =>
      ({
        id: `o-${town}`,
        supplierId: KEY.supplierId,
        supplierCode: 'kompas',
        hotelExternalId: KEY.hotelExternalId,
        hotelKey: null,
        externalOfferId: '0x1',
        checkIn: KEY.checkIn,
        nights: KEY.nights,
        adults: KEY.adults,
        childrenAges: KEY.childrenAges,
        price: 700,
        currency: 'USD',
        request: { TOWNFROMINC: town },
      }) as unknown as StoredOffer;
    const parent = (departure: string) => ({ query: { departure, country: 'Турция' } }) as never;

    const bishkek = await variants.storedVariants(offer('1'), parent('Бишкек'));
    const almaty = await variants.storedVariants(offer('2'), parent('Алматы'));
    const again = await variants.storedVariants(offer('1'), parent('Бишкек'));

    expect(asked).toEqual(['1', '2']);
    expect(bishkek).toMatchObject({ kind: 'found', cached: false });
    expect(almaty).toMatchObject({ kind: 'found', cached: false });
    expect(almaty).not.toEqual(bishkek);
    expect(again).toMatchObject({ kind: 'found', cached: true });
  });

  it('stores the variants under the offer’s date, nights and party, without filters or a budget', () => {
    expect(
      variantsQuery(
        { departure: 'Бишкек', country: 'Вьетнам' },
        { checkIn: '2026-12-17', nights: 7, adults: 2, childrenAges: [4] },
      ),
    ).toEqual({
      departure: 'Бишкек',
      country: 'Вьетнам',
      resorts: [],
      checkIn: { from: '2026-12-17', to: '2026-12-17' },
      nights: { from: 7, to: 7 },
      adults: 2,
      childrenAges: [4],
      meals: [],
      stars: [],
    });
  });

  it('keeps one variant per room, meal and placement — the cheapest — and tells an extra bed apart', () => {
    const kept = uniqueVariants([
      record('GARDEN BUNGALOW', 2_296, { raw: { placement: '2 ADL + 1 CHD' } }),
      record('GARDEN BUNGALOW', 2_310, { raw: { placement: '2 ADL + 1 CHD', tour: 'other' } }),
      record('SEA VIEW BUNGALOW', 2_355, { raw: { placement: '2 ADL + 1 CHD' } }),
      record('garden  bungalow', 2_400, { raw: { placement: '2 ADL + 1 CHD EXB' } }),
      record('GARDEN BUNGALOW', 2_450, { meal: 'HB', raw: { placement: '2 ADL + 1 CHD' } }),
      record('GARDEN BUNGALOW', 2_500),
    ]);

    expect(kept.map((variant) => [variant.room, variant.meal, variant.price])).toEqual([
      ['GARDEN BUNGALOW', 'BB', 2_296],
      ['SEA VIEW BUNGALOW', 'BB', 2_355],
      ['garden  bungalow', 'BB', 2_400],
      ['GARDEN BUNGALOW', 'HB', 2_450],
      ['GARDEN BUNGALOW', 'BB', 2_500],
    ]);
    expect(uniqueVariants([])).toEqual([]);
  });
});
