import { type SettingKey, settingDefinition } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierBookingCalc, TravelSupplier } from '../suppliers/travel-supplier.js';
import { BOOKING_CALC_WAIT_MS, BOOKING_FLIGHTS_WAIT_MS, OfferFinalPrice } from './final-price.js';
import type { OfferCharges } from './offer-charges.js';
import type { ChargesOffer } from './offer-contents.js';
import type { StoredOffer } from './search-store.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
/** The block tour of Phuket over the New Year (reference, section 15): 2 223,30 USD and 179. */
const offerOf = (n: number, fields: Partial<ChargesOffer> = {}): ChargesOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplierId: SUPPLIER,
  externalOfferId: `0x${n}`,
  currency: 'USD',
  fxRate: null,
  request: { currencyId: '2' },
  raw: { currencyId: '2' },
  checkIn: '2026-12-26',
  nights: 6,
  price: 2_223.3,
  ...fields,
});
const charges = (tour: number, total: number): OfferCharges => ({
  status: 'found',
  complete: true,
  tour,
  currency: 'USD',
  total,
  required: [],
  otherCurrency: [],
  optional: [],
  dinner: 'required',
});
const LIST = charges(2_223.3, 2_402.3);

function serviceWith(
  calc: (
    externalId: string,
    signal: AbortSignal | undefined,
    flights: boolean,
  ) => Promise<SupplierBookingCalc>,
  options: { enabled?: boolean; rooms?: ChargesOffer[] } = {},
) {
  const asked: [string, string][] = [];
  // Whether each draft was asked with the flights of a scheduled flight (stage 10, part 51).
  const flightsAsked: boolean[] = [];
  const adapter = {
    capabilities: new Set(['offerContents', 'bookingCalc']),
    calcOffer: (
      query: { externalId: string; currencyId: string; flights?: boolean },
      call?: { signal?: AbortSignal },
    ) => {
      asked.push([query.externalId, query.currencyId]);
      flightsAsked.push(query.flights === true);
      return calc(query.externalId, call?.signal, query.flights === true);
    },
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) => Promise.resolve(id === SUPPLIER ? { id, enabled: true } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const settings = {
    get: (key: SettingKey) =>
      Promise.resolve(
        key === 'search.bookingCalc' ? (options.enabled ?? true) : settingDefinition(key).default,
      ),
  } as never;
  const store = {
    findOffer: (id: string) =>
      Promise.resolve(options.rooms?.find((one) => one.id === id) as StoredOffer | undefined),
  };
  const warned: Record<string, unknown>[] = [];
  const service = new OfferFinalPrice(
    suppliers,
    settings,
    { warn: (fields) => warned.push(fields) },
    store,
  );
  return { service, asked, warned, flightsAsked };
}
const priced = (price: number, currency = 'USD'): SupplierBookingCalc => ({
  status: 'priced',
  price,
  currency,
  currencyId: currency === 'EUR' ? '3' : '2',
});
/** A tour on a scheduled flight sold apart (stage 10, part 51: the price of its draft is not asked). */
const GDS: SupplierBookingCalc = { status: 'gds', flights: null };

describe('the final price of an offer by the price of a draft of a claim (stage 10, part 41)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the price of the draft of a tour on a block of seats, in the currency of the price: 2 401,87 USD', async () => {
    const { service, asked } = serviceWith(() => Promise.resolve(priced(2_401.87)));

    expect(await service.forOffer(offerOf(1), LIST)).toEqual({
      total: 2_401.87,
      currency: 'USD',
      source: 'calc',
      listTotal: 2_402.3,
    });
    expect(asked).toEqual([['0x1', '2']]);
  });

  it('never takes the price of a draft of a scheduled flight sold apart: it has no flight — the search and the extras', async () => {
    const { service } = serviceWith(() => Promise.resolve(GDS));

    expect(
      await service.forOffer(offerOf(2, { currency: 'EUR', raw: { currencyId: '3' } }), {
        ...LIST,
        currency: 'EUR',
        total: 2_065.66,
      }),
    ).toEqual({
      total: 2_065.66,
      currency: 'EUR',
      source: 'sum',
      reason: 'gds',
      listTotal: 2_065.66,
    });
  });

  it('never takes a draft in another currency', async () => {
    const { service } = serviceWith(() => Promise.resolve(priced(1_263.11, 'EUR')));
    expect(await service.forOffer(offerOf(3), LIST)).toMatchObject({
      source: 'sum',
      reason: 'other_currency',
      total: 2_402.3,
    });
  });

  it('remembers why a draft was not taken, as it does the price: no second request', async () => {
    const gds = serviceWith(() => Promise.resolve(GDS));
    const gdsOffer = offerOf(2, { currency: 'EUR', raw: { currencyId: '3' } });
    const gdsList = { ...LIST, currency: 'EUR', total: 2_065.66 };
    await gds.service.forOffer(gdsOffer, gdsList);
    expect(await gds.service.forOffer(gdsOffer, gdsList)).toMatchObject({ reason: 'gds' });
    expect(gds.asked).toHaveLength(1);

    const other = serviceWith(() => Promise.resolve(priced(1_263.11, 'EUR')));
    await other.service.forOffer(offerOf(3), LIST);
    expect(await other.service.forOffer(offerOf(3), LIST)).toMatchObject({
      reason: 'other_currency',
    });
    expect(other.asked).toHaveLength(1);
  });

  it('tells a supplier whose API has no booking, and a failure', async () => {
    const off = serviceWith(() => Promise.resolve({ status: 'off' }));
    expect(await off.service.forOffer(offerOf(4), LIST)).toMatchObject({
      source: 'sum',
      reason: 'off',
    });
    const failing = serviceWith(() => Promise.reject(new Error('unavailable')));
    expect(await failing.service.forOffer(offerOf(5), LIST)).toMatchObject({
      source: 'sum',
      reason: 'failed',
      total: 2_402.3,
    });
    expect(failing.warned).toHaveLength(1);
  });

  it('waits for the draft BOOKING_CALC_WAIT_MS at most, then gives it up: not received', async () => {
    vi.useFakeTimers();
    const { service } = serviceWith(
      (_id, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const final = service.forOffer(offerOf(6), LIST);
    await vi.advanceTimersByTimeAsync(BOOKING_CALC_WAIT_MS);

    expect(await final).toMatchObject({ source: 'sum', reason: 'failed' });
    expect(BOOKING_CALC_WAIT_MS).toBe(9_000);
  });

  it('prices each room of a variant of several rooms apart, and takes the sum only when every room is priced', async () => {
    const one = offerOf(7, { price: 1_000 });
    const two = offerOf(8, { price: 900 });
    const rooms = offerOf(9, {
      externalOfferId: '0x7',
      price: 1_900,
      raw: { currencyId: '2', aminRooms: [{ offerId: one.id }, { offerId: two.id }] },
    });
    const both = serviceWith((id) => Promise.resolve(priced(id === '0x7' ? 1_100 : 950)), {
      rooms: [one, two],
    });
    expect(await both.service.forOffer(rooms, charges(1_900, 2_050))).toEqual({
      total: 2_050,
      currency: 'USD',
      source: 'calc',
      listTotal: 2_050,
    });
    expect(both.asked.map(([id]) => id)).toEqual(['0x7', '0x8']);

    const half = serviceWith((id) => Promise.resolve(id === '0x7' ? priced(1_100) : GDS), {
      rooms: [one, two],
    });
    expect(await half.service.forOffer(rooms, charges(1_900, 2_050))).toMatchObject({
      source: 'sum',
      reason: 'gds',
      total: 2_050,
    });
  });

  it('asks nothing while the setting is off, and asks a price once in ten minutes', async () => {
    const off = serviceWith(() => Promise.resolve(priced(1)), { enabled: false });
    expect(await off.service.forOffer(offerOf(10), LIST)).toMatchObject({
      source: 'sum',
      reason: 'disabled',
    });
    expect(off.asked).toHaveLength(0);

    const { service, asked } = serviceWith(() => Promise.resolve(priced(2_401.87)));
    await service.forOffer(offerOf(11), LIST);
    await service.forOffer(offerOf(11), LIST);
    expect(asked).toHaveLength(1);
  });
});

describe('the flights of a scheduled flight read off the draft (stage 10, part 51)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** FZ 1690 and FZ 1689 of the probe of 01.12.2026, as the adapter reads them. */
  const DRAFT_FLIGHTS = {
    there: [
      {
        date: '2026-12-14',
        number: 'FZ 1690',
        departure: { code: 'BSZ', time: '05:55' },
        arrival: { code: 'DXB', time: '08:55' },
        arrivalDayShift: 0,
        seats: 'unknown' as const,
      },
    ],
    back: [
      {
        date: '2026-12-20',
        number: 'FZ 1689',
        departure: { code: 'DXB', time: '22:25' },
        arrival: { code: 'BSZ', time: '04:55' },
        arrivalDayShift: 1,
        seats: 'unknown' as const,
      },
    ],
  };
  const WITH_FLIGHTS: SupplierBookingCalc = { status: 'gds', flights: DRAFT_FLIGHTS };

  it('asks the flights only when they are asked, and gives them beside the price of the search', async () => {
    const { service, flightsAsked } = serviceWith((_id, _signal, flights) =>
      Promise.resolve(flights ? WITH_FLIGHTS : GDS),
    );

    const final = await service.forOffer(offerOf(12), LIST, { flights: true });

    expect(final).toMatchObject({ source: 'sum', reason: 'gds', total: 2_402.3 });
    expect(final.flights?.there).toEqual([
      {
        date: '2026-12-14',
        number: 'FZ 1690',
        airline: null,
        aircraft: null,
        departure: { town: null, airport: null, code: 'BSZ', terminal: null, time: '05:55' },
        arrival: { town: null, airport: null, code: 'DXB', terminal: null, time: '08:55' },
        arrivalDayShift: 0,
        seats: 'unknown',
        baggageKg: null,
        handBaggageKg: null,
      },
    ]);
    expect(final.flights?.back?.[0]).toMatchObject({ number: 'FZ 1689', arrivalDayShift: 1 });
    expect(flightsAsked).toEqual([true]);

    const plain = serviceWith(() => Promise.resolve(GDS));
    expect(await plain.service.forOffer(offerOf(13), LIST)).not.toHaveProperty('flights');
    expect(plain.flightsAsked).toEqual([false]);
  });

  it('asks a scheduled flight kept without its flights again once they are asked, then keeps them', async () => {
    const { service, flightsAsked } = serviceWith((_id, _signal, flights) =>
      Promise.resolve(flights ? WITH_FLIGHTS : GDS),
    );

    await service.forOffer(offerOf(12), LIST);
    await service.forOffer(offerOf(12), LIST, { flights: true });
    const kept = await service.forOffer(offerOf(12), LIST, { flights: true });
    await service.forOffer(offerOf(12), LIST);

    expect(flightsAsked).toEqual([false, true]);
    expect(kept.flights?.there?.[0]?.number).toBe('FZ 1690');
  });

  it('asks the flights of the first room of a variant of several rooms only (review of part 51)', async () => {
    const one = offerOf(7, { price: 1_000 });
    const two = offerOf(8, { price: 900 });
    const rooms = offerOf(9, {
      externalOfferId: '0x7',
      price: 1_900,
      raw: { currencyId: '2', aminRooms: [{ offerId: one.id }, { offerId: two.id }] },
    });
    const { service, flightsAsked } = serviceWith(
      (_id, _signal, flights) => Promise.resolve(flights ? WITH_FLIGHTS : GDS),
      { rooms: [one, two] },
    );

    const final = await service.forOffer(rooms, LIST, { flights: true });

    expect(flightsAsked).toEqual([true, false]);
    expect(final.flights?.there?.[0]?.number).toBe('FZ 1690');
  });

  it('gives no flights when the booking told none (kept so), and none of a tour on a block of seats', async () => {
    const none = serviceWith(() => Promise.resolve(GDS));
    expect(await none.service.forOffer(offerOf(14), LIST, { flights: true })).toMatchObject({
      reason: 'gds',
    });
    expect(await none.service.forOffer(offerOf(14), LIST, { flights: true })).not.toHaveProperty(
      'flights',
    );
    expect(none.flightsAsked).toEqual([true]);

    const block = serviceWith(() => Promise.resolve(priced(2_401.87)));
    expect(await block.service.forOffer(offerOf(15), LIST, { flights: true })).toEqual({
      total: 2_401.87,
      currency: 'USD',
      source: 'calc',
      listTotal: 2_402.3,
    });
  });

  it('waits BOOKING_FLIGHTS_WAIT_MS for a draft whose flights are asked, BOOKING_CALC_WAIT_MS for the others', async () => {
    vi.useFakeTimers();
    const slow = (_id: string, signal: AbortSignal | undefined) =>
      new Promise<SupplierBookingCalc>((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve(WITH_FLIGHTS);
        }, 12_000);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      });
    const { service } = serviceWith(slow);

    const withThem = service.forOffer(offerOf(16), LIST, { flights: true });
    const without = service.forOffer(offerOf(17), LIST);
    await vi.advanceTimersByTimeAsync(12_000);

    expect(await without).toMatchObject({ reason: 'failed' });
    expect(await withThem).toMatchObject({
      reason: 'gds',
      flights: { there: [{ number: 'FZ 1690' }] },
    });
    expect(BOOKING_FLIGHTS_WAIT_MS).toBe(14_000);
  });
});
