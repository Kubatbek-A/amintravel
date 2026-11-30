import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOMS_RAW_KEY } from '../ai/room-search.js';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import { readExtras, readPackage } from '../suppliers/samo/samo-offer-contents.js';
import type {
  SupplierContentsQuery,
  SupplierExtra,
  SupplierPackageItem,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import type { OfferCharges } from './offer-charges.js';
import {
  type ChargesOffer,
  LIST_EXTRAS_WAIT_MS,
  OFFER_CONTENTS_RETRY_MS,
  OfferContents,
} from './offer-contents.js';
import type { StoredOffer } from './search-store.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/charges');
const NOT_SECRET = (): boolean => false;
const answer = (file: string, action: string): unknown =>
  (JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Record<string, unknown>)[action];
const extras = (tour: string): SupplierExtra[] =>
  readExtras(
    answer(`${tour}.SearchTour_ADDITIONAL_SERVICES.json`, 'SearchTour_ADDITIONAL_SERVICES'),
    NOT_SECRET,
  )!;

/** An offer of Innvista over the New Year in euros: the id of the price is `0x<n>`. */
const offerOf = (n: number, fields: Partial<ChargesOffer> = {}): ChargesOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplierId: SUPPLIER,
  externalOfferId: `0x${n}`,
  currency: 'EUR',
  fxRate: null,
  request: { currencyId: '2', departureId: '912', tourKey: '4560' },
  raw: { currencyId: '3', checkOut: '2027-01-03' },
  checkIn: '2026-12-28',
  nights: 6,
  price: 1865.66,
  ...fields,
});
const ROOM_ONE = offerOf(1);
const ROOM_TWO = offerOf(2, { price: 1572.02 });
/** The variant of the two rooms: the first room's offer stored as a list of its own. */
const ROOMS = offerOf(9, {
  externalOfferId: '0x1',
  price: 3437.68,
  raw: {
    currencyId: '3',
    [ROOMS_RAW_KEY]: [
      {
        offerId: ROOM_ONE.id,
        adults: 2,
        childrenAges: [],
        room: 'STANDARD ROOM',
        meal: 'AI',
        price: 1865.66,
        currency: 'EUR',
        priceKgs: null,
      },
      {
        offerId: ROOM_TWO.id,
        adults: 1,
        childrenAges: [9],
        room: 'STANDARD ROOM',
        meal: 'AI',
        price: 1572.02,
        currency: 'EUR',
        priceKgs: null,
      },
    ],
  },
});

/** The service over one supplier; what its adapter and the store were asked and kept. */
function serviceWith(
  answers: {
    extras?: (query: SupplierContentsQuery) => Promise<SupplierExtra[] | null>;
    packages?: () => Promise<SupplierPackageItem[] | null>;
  } = {},
) {
  const asked: [string, string | undefined][] = [];
  const kept: Map<string, OfferCharges>[] = [];
  const adapter = {
    capabilities: new Set(['offerContents']),
    getOfferExtras: (query: SupplierContentsQuery) => {
      asked.push([query.externalId, query.currencyId]);
      return (
        answers.extras?.(query) ??
        Promise.resolve(
          extras(
            query.externalId === '0x2'
              ? 'kompas.ny-belek-innvista-child'
              : 'kompas.ny-belek-innvista',
          ),
        )
      );
    },
    getOfferPackage: () => answers.packages?.() ?? Promise.resolve(null),
    getOfferFlights: () => Promise.resolve(null),
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) => Promise.resolve(id === SUPPLIER ? { id, enabled: true } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const store = {
    findOffer: (id: string) =>
      Promise.resolve([ROOM_ONE, ROOM_TWO].find((one) => one.id === id) as StoredOffer | undefined),
    keepCharges: (charges: ReadonlyMap<string, OfferCharges>) => {
      kept.push(new Map(charges));
      return Promise.resolve();
    },
  };
  const service = new OfferContents(suppliers, { warn: () => undefined }, store);
  return { service, asked, kept };
}

describe('the required extras of each variant before the list (stage 10, part 41)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the extras of every room of a variant of several rooms in the currency of the price: 200 + 150 EUR', async () => {
    const { service, asked, kept } = serviceWith();

    const charges = await service.chargesFor([ROOMS], 1_000);

    expect(asked).toEqual([
      ['0x1', '3'],
      ['0x2', '3'],
    ]);
    expect(charges.get(ROOMS.id)).toMatchObject({
      status: 'found',
      complete: true,
      total: 3787.68,
      dinner: 'required',
    });
    expect(charges.get(ROOMS.id)?.required[0]).toMatchObject({ amount: 350, rooms: [200, 150] });
    // Kept with the offer, for the turns after.
    expect(kept.map((one) => [...one.keys()])).toEqual([[ROOMS.id]]);
  });

  it('asks a room once: the answer is kept by the supplier, the price and the currency', async () => {
    const { service, asked } = serviceWith();

    await service.chargesFor([ROOM_ONE], 1_000);
    // The same price in a list stored of its own: another id, the same answer.
    await service.chargesFor([offerOf(7, { externalOfferId: '0x1' })], 1_000);

    expect(asked).toEqual([['0x1', '3']]);
  });

  it('tells a room not answered in time: unknown; the answer kept for the next', async () => {
    vi.useFakeTimers();
    let answer: (value: SupplierExtra[]) => void = () => undefined;
    const { service, asked } = serviceWith({
      extras: () => new Promise((resolve) => (answer = resolve)),
    });

    const late = service.chargesFor([ROOM_ONE], LIST_EXTRAS_WAIT_MS);
    await vi.advanceTimersByTimeAsync(LIST_EXTRAS_WAIT_MS);
    expect((await late).get(ROOM_ONE.id)).toMatchObject({ status: 'unknown', complete: false });

    answer(extras('kompas.ny-belek-innvista'));
    await vi.advanceTimersByTimeAsync(0);
    expect((await service.chargesFor([ROOM_ONE], 1_000)).get(ROOM_ONE.id)?.total).toBe(2065.66);
    expect(asked).toHaveLength(1);
  });

  it('does not wait again for a request that was late once (the second list is not slowed)', async () => {
    vi.useFakeTimers();
    const { service, asked } = serviceWith({ extras: () => new Promise(() => undefined) });

    const first = service.chargesFor([ROOM_ONE], LIST_EXTRAS_WAIT_MS);
    await vi.advanceTimersByTimeAsync(LIST_EXTRAS_WAIT_MS);
    expect((await first).get(ROOM_ONE.id)?.complete).toBe(false);

    // No timer is advanced: the second read must not wait at all.
    expect(
      (await service.chargesFor([ROOM_ONE], LIST_EXTRAS_WAIT_MS)).get(ROOM_ONE.id)?.complete,
    ).toBe(false);
    expect(asked).toHaveLength(1);
  });

  it('does not ask again for a minute after a failure', async () => {
    const { service, asked } = serviceWith({ extras: () => Promise.resolve(null) });

    expect((await service.chargesFor([ROOM_ONE], 1_000)).get(ROOM_ONE.id)?.status).toBe('unknown');
    await service.chargesFor([ROOM_ONE], 1_000);
    expect(asked).toHaveLength(1);
    expect(OFFER_CONTENTS_RETRY_MS).toBe(60_000);
  });

  it('gives the list the charges of each variant priced, the dinner by its package (Crystal Bay)', async () => {
    const items = readPackage(
      answer('crystalbay.ny-phuquoc.SearchTour_PACKET.json', 'SearchTour_PACKET'),
      NOT_SECRET,
    );
    const { service } = serviceWith({
      extras: () => Promise.resolve([]),
      packages: () => Promise.resolve(items),
    });

    const facts = await service.listFacts(
      [offerOf(3, { currency: 'USD', price: 8529, checkIn: '2026-12-31', nights: 7 })],
      1_000,
      { ask: true },
    );

    expect([...(facts.charges ?? new Map()).values()]).toEqual([
      expect.objectContaining({ status: 'none', total: 8529, dinner: 'included' }),
    ]);
  });

  it('reads the rooms of a variant as room-search keeps them', () => {
    expect(ROOMS_RAW_KEY).toBe('aminRooms');
  });
});
