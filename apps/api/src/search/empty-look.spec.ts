import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import {
  type NearestDate,
  nearestDates,
  nearestWindow,
  noSeatDates,
  windowChunks,
} from './empty-look.js';

const offer = (checkIn: string, more: Partial<SupplierOffer> = {}): SupplierOffer => ({
  externalId: `0x${checkIn}`,
  hotelExternalId: '1',
  hotelName: 'Yalong Pearl Hotel',
  resortExternalId: '113',
  resortName: 'Sanya',
  room: 'Superior',
  meal: 'BB',
  checkIn,
  nights: 7,
  price: 1_000,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'no',
  flightBack: 'no',
  stopSale: false,
  request: {},
  details: {},
  ...more,
});
const near = (checkIn: string, price: number): NearestDate => ({
  checkIn,
  nights: 7,
  price,
  currency: 'USD',
  priceKgs: null,
});

describe('the window of the nearest dates (stage 10, part 9)', () => {
  it('is a week before the dates, not before tomorrow, to a month after', () => {
    expect(
      nearestWindow({ from: '2026-12-30', to: '2026-12-31' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2026-12-23', to: '2027-01-30' });
    expect(
      nearestWindow({ from: '2026-11-22', to: '2026-11-25' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2026-11-20', to: '2026-12-25' });
  });

  it('is the month after only for a long window, and none past the last day', () => {
    expect(
      nearestWindow({ from: '2027-01-01', to: '2027-01-31' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2027-02-01', to: '2027-03-02' });
    expect(
      nearestWindow({ from: '2028-04-20', to: '2028-05-19' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2028-04-13', to: '2028-05-19' });
    expect(
      nearestWindow({ from: '2028-05-19', to: '2028-05-19' }, '2028-05-18', '2028-05-19'),
    ).toBeUndefined();
  });
});

describe('the window cut for the requests by date (stage 10, part 9)', () => {
  it('stays one when it is 31 days or fewer, else the latest chunk first, none longer than 31 days', () => {
    expect(windowChunks({ from: '2026-12-23', to: '2027-01-22' })).toEqual([
      { from: '2026-12-23', to: '2027-01-22' },
    ]);
    expect(windowChunks({ from: '2026-12-23', to: '2027-01-29' })).toEqual([
      { from: '2026-12-30', to: '2027-01-29' },
      { from: '2026-12-23', to: '2026-12-29' },
    ]);
  });
});

describe('what an empty search was looked into (stage 10, part 9)', () => {
  it('takes the dates whose flight there or back is full, the hotel for sale', () => {
    expect(
      noSeatDates([
        offer('2026-12-31'),
        offer('2026-12-30', { flightThere: 'yes' }),
        offer('2026-12-30'),
        offer('2026-12-29', { flightThere: 'yes', flightBack: 'yes' }),
        offer('2026-12-28', { stopSale: true }),
        offer('2026-12-27', { hotelAvailability: 'no' }),
      ]),
    ).toEqual(['2026-12-30', '2026-12-31']);
  });

  it('gives the cheapest of each date, the three nearest to the dates, in order', () => {
    const dates = { from: '2026-12-30', to: '2026-12-31' };
    const found = nearestDates(
      [
        near('2027-01-06', 900),
        near('2026-12-24', 950),
        near('2027-01-06', 1_000),
        near('2027-01-20', 1_100),
        near('2026-12-30', 1_200),
        near('2027-01-02', 1_300),
      ],
      dates,
    );

    expect(found.map((one) => [one.checkIn, one.price])).toEqual([
      ['2026-12-24', 950],
      ['2027-01-02', 1_300],
      ['2027-01-06', 900],
    ]);
    expect(nearestDates([], dates)).toEqual([]);
  });
});
