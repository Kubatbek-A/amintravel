import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierContentsQuery,
  SupplierOfferContents,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import {
  type ContentsOffer,
  contentsCurrencyOf,
  OFFER_CONTENTS_RETRY_MS,
  OFFER_CONTENTS_TTL_MS,
  OfferContents,
  toOfferContents,
} from './offer-contents.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const OFFER: ContentsOffer = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplierId: SUPPLIER,
  externalOfferId: '0x0A',
  currency: 'USD',
  fxRate: 87.5,
  request: { currencyId: '2' },
  raw: { currencyId: '2' },
};

/** What the supplier of the tests says of an offer: the block tour of Phuket, shortened. */
const SAID: SupplierOfferContents = {
  items: [
    { kind: 'flight', name: 'Алматы -> Пхукет, ECONOM', dateFrom: '2026-12-21', stopped: false },
    { kind: 'hotel', name: 'BAAN SS KARON 3*', stopped: true },
  ],
  there: [
    {
      date: '2026-12-21',
      number: 'VSV 5229',
      airline: 'Sunday Airlines',
      departure: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '02:00' },
      arrival: { town: 'Пхукет', code: 'HKT', time: '11:00' },
      arrivalDayShift: 0,
      seats: 'yes',
      baggageKg: 23,
    },
  ],
  back: null,
  extras: [
    {
      group: 'Трансфер',
      name: 'TH: Ind: A/P Phuket - Hotel Phuket.',
      title: 'TH: Ind: A/P Phuket - Hotel Phuket. (BAAN SS KARON)',
      price: 52,
      currency: 'USD',
      required: false,
    },
    {
      group: 'Трансфер',
      name: 'Ind',
      title: 'Ind',
      price: 23_452,
      currency: 'KZT',
      required: true,
    },
  ],
  failed: 0,
};

/** The service over one supplier whose adapter answers `answer`; `asked` — what it was asked. */
function serviceWith(
  answer: () => Promise<SupplierOfferContents>,
  supplier: { enabled: boolean; contents: boolean } = { enabled: true, contents: true },
) {
  const asked: SupplierContentsQuery[] = [];
  const adapter = {
    capabilities: new Set(supplier.contents ? ['offerContents'] : []),
    getOfferContents: (query: SupplierContentsQuery) => {
      asked.push(query);
      return answer();
    },
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) =>
      Promise.resolve(id === SUPPLIER ? { id, enabled: supplier.enabled } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const warned: Record<string, unknown>[] = [];
  const service = new OfferContents(suppliers, { warn: (fields) => warned.push(fields) });
  return { service, asked, warned };
}

describe('what an offer is made of (stage 9, part 5)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the supplier of the offer by its id and the currency of its price, and keeps the answer 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { service, asked } = serviceWith(() => Promise.resolve(SAID));

    const first = await service.forOffer(OFFER, 1_000);
    const again = await service.forOffer(OFFER, 1_000);
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_TTL_MS + 1);
    await service.forOffer(OFFER, 1_000);

    expect(asked).toEqual([
      { externalId: '0x0A', currencyId: '2' },
      { externalId: '0x0A', currencyId: '2' },
    ]);
    expect(again).toBe(first);
    expect(first).toEqual({
      status: 'found',
      items: [
        {
          kind: 'flight',
          name: 'Алматы -> Пхукет, ECONOM',
          dateFrom: '2026-12-21',
          dateTo: null,
          url: null,
          stopped: false,
        },
        {
          kind: 'hotel',
          name: 'BAAN SS KARON 3*',
          dateFrom: null,
          dateTo: null,
          url: null,
          stopped: true,
        },
      ],
      there: [
        {
          date: '2026-12-21',
          number: 'VSV 5229',
          airline: 'Sunday Airlines',
          aircraft: null,
          departure: { town: 'Алматы', airport: null, code: 'ALA', terminal: 'T2', time: '02:00' },
          arrival: { town: 'Пхукет', airport: null, code: 'HKT', terminal: null, time: '11:00' },
          arrivalDayShift: 0,
          seats: 'yes',
          baggageKg: 23,
          handBaggageKg: null,
        },
      ],
      back: null,
      // The extra in tenge is not in the currency of the price: left out.
      extras: [
        {
          group: 'Трансфер',
          name: 'TH: Ind: A/P Phuket - Hotel Phuket.',
          title: 'TH: Ind: A/P Phuket - Hotel Phuket. (BAAN SS KARON)',
          price: 52,
          currency: 'USD',
          priceKgs: 4_550,
          required: false,
          dateFrom: null,
          dateTo: null,
          url: null,
        },
      ],
    });
  });

  it('asks in the currency of the search an offer stored before its own was kept, and in none without either', () => {
    expect(contentsCurrencyOf({ request: { currencyId: '2' }, raw: {} })).toBe('2');
    expect(contentsCurrencyOf({ request: { currencyId: '2' }, raw: { currencyId: '3' } })).toBe(
      '3',
    );
    expect(contentsCurrencyOf({ request: {}, raw: {} })).toBeUndefined();
    expect(contentsCurrencyOf({ request: { currencyId: 'USD' }, raw: { currencyId: 2 } })).toBe(
      undefined,
    );
  });

  it('gives the extras in the currency of the price or in dollars, no som price without its rate', () => {
    // Tenge is never told; dollars are, as they came, with no som price: the rate of the offer is
    // of its own currency.
    const euros = toOfferContents(SAID, { currency: 'EUR', fxRate: 91 });
    expect(euros.extras).toHaveLength(1);
    expect(euros.extras?.[0]).toMatchObject({ price: 52, currency: 'USD', priceKgs: null });
    const dollars = toOfferContents(SAID, { currency: 'usd', fxRate: null });
    expect(dollars.extras?.[0]).toMatchObject({ price: 52, priceKgs: null });
    const nothing = toOfferContents(
      { items: null, there: null, back: null, extras: null, failed: 0 },
      { currency: 'USD', fxRate: 87.5 },
    );
    expect(nothing).toEqual({
      status: 'found',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
  });

  it('asks with the times of the flight there of the price, and gives the flights of a day to choose from (stage 9, part 5b)', async () => {
    const leg = SAID.there![0]!;
    const late = { ...leg, number: 'VSV 5314', departure: { ...leg.departure, time: '23:20' } };
    const { service, asked } = serviceWith(() =>
      Promise.resolve({ ...SAID, there: null, thereOptions: [leg, late], backOptions: [late] }),
    );
    const timed: ContentsOffer = {
      ...OFFER,
      raw: { currencyId: '2', departureTimes: ['02:00', '23:20'] },
    };

    const contents = await service.forOffer(timed, 1_000);

    expect(asked).toEqual([
      { externalId: '0x0A', currencyId: '2', departureTimes: ['02:00', '23:20'] },
    ]);
    expect(contents.there).toBeNull();
    expect(
      contents.thereOptions?.map((one) => [one.number, one.departure.time, one.handBaggageKg]),
    ).toEqual([
      ['VSV 5229', '02:00', null],
      ['VSV 5314', '23:20', null],
    ]);
    expect(contents.backOptions?.map((one) => one.number)).toEqual(['VSV 5314']);
    // An offer without the times is asked as before, and the contents have no options.
    expect(toOfferContents(SAID, OFFER)).not.toHaveProperty('thereOptions');
  });

  it('asks nothing of a supplier switched off or without the capability', async () => {
    for (const supplier of [
      { enabled: false, contents: true },
      { enabled: true, contents: false },
    ]) {
      const { service, asked } = serviceWith(() => Promise.resolve(SAID), supplier);

      expect(await service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'off', items: null });
      expect(asked).toHaveLength(0);
    }
    const { service } = serviceWith(() => Promise.resolve(SAID));
    expect(await service.forOffer({ ...OFFER, supplierId: 'another' }, 1_000)).toMatchObject({
      status: 'off',
    });
  });

  it('shares one request between callers, is unavailable after the wait and keeps the late answer for the next', async () => {
    let answer: (contents: SupplierOfferContents) => void = () => undefined;
    const { service, asked } = serviceWith(
      () => new Promise<SupplierOfferContents>((resolve) => (answer = resolve)),
    );

    const [late, other] = await Promise.all([
      service.forOffer(OFFER, 20),
      service.forOffer(OFFER, 20),
    ]);
    answer(SAID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const next = await service.forOffer(OFFER, 20);

    expect(late).toEqual({
      status: 'unavailable',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
    expect(other).toEqual(late);
    expect(next.status).toBe('found');
    expect(asked).toHaveLength(1);
  });

  it('is unavailable on a failure, logs its code only, and asks again next time', async () => {
    let fail = true;
    const { service, asked, warned } = serviceWith(() =>
      fail ? Promise.reject(new Error('a secret text')) : Promise.resolve(SAID),
    );

    expect(await service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'unavailable' });
    fail = false;
    expect(await service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'found' });
    expect(asked).toHaveLength(2);
    expect(warned).toEqual([{ offerId: OFFER.id, code: 'internal' }]);
  });

  it('is unavailable when every request of the supplier failed, keeps a part failed a minute only', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const nothing: SupplierOfferContents = {
      items: null,
      there: null,
      back: null,
      extras: null,
      failed: 3,
    };
    const all = serviceWith(() => Promise.resolve(nothing));

    expect(await all.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'unavailable' });
    expect(await all.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'unavailable' });
    expect(all.asked).toHaveLength(2);
    expect(all.warned).toEqual([
      { offerId: OFFER.id, code: 'failed' },
      { offerId: OFFER.id, code: 'failed' },
    ]);

    const part = serviceWith(() => Promise.resolve({ ...SAID, extras: null, failed: 1 }));
    expect(await part.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'found' });
    expect(await part.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'found' });
    expect(part.asked).toHaveLength(1);
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_RETRY_MS + 1);
    await part.service.forOffer(OFFER, 1_000);
    expect(part.asked).toHaveLength(2);
  });
});
